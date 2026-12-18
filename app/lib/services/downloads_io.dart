import 'dart:io';
import 'dart:ui' as ui;
import 'dart:convert';
import 'dart:async';
import 'package:crypto/crypto.dart';
import 'package:flutter/painting.dart';
import 'package:http/http.dart' as http;
import 'package:path_provider/path_provider.dart';
import '../models/image_item.dart';
import 'downloads.dart';

Downloads createDownloads() => DiskDownloads();
// Windows 引擎的图片文件映射需要显式长路径，下载目录包含两个摘要。
String _imagePath(String file) {
  if (!Platform.isWindows) return file;
  if (file.startsWith('\\\\?\\')) return file;
  final path = File(file).absolute.path.replaceAll('/', '\\');
  // 为漫画、章节、版本摘要、文件名和临时后缀预留 110 个字符。
  if (path.length + 110 < 260) return path;
  return path.startsWith('\\\\')
      ? '\\\\?\\UNC\\${path.substring(2)}'
      : '\\\\?\\$path';
}

ImageProvider<Object> localImage(String file) =>
    FileImage(File(_imagePath(file)));

class DiskDownloads implements Downloads {
  DiskDownloads({
    this.root = getApplicationSupportDirectory,
    this.limit = 1024 * 1024 * 1024,
    this.createClient = http.Client.new,
  });
  final Future<Directory> Function() root;
  final int limit;
  final http.Client Function() createClient;
  bool busy = false;
  String digest(String value) => sha256.convert(utf8.encode(value)).toString();
  String fingerprint(List<ImageItem> images) => digest(
    jsonEncode([
      for (final i in images) [i.id, i.url],
    ]),
  );
  Future<Directory> folder(String server) async {
    final parent = await root();
    final dir = Directory(
      _imagePath(
        '${parent.path}${Platform.pathSeparator}chapters-${digest(server)}',
      ),
    );
    await dir.create(recursive: true);
    if (await FileSystemEntity.isLink(dir.path)) {
      throw const FileSystemException('下载目录无效');
    }
    return dir;
  }

  // 逐页解码缩小后的首帧，避免只凭 MIME 和文件摘要发布损坏的源图。
  Future<void> _verifyFrame(File file) async {
    final buffer = await ui.ImmutableBuffer.fromFilePath(_imagePath(file.path));
    try {
      final descriptor = await ui.ImageDescriptor.encoded(buffer);
      try {
        final codec = await descriptor.instantiateCodec(
          targetWidth: 1,
          targetHeight: 1,
        );
        try {
          final frame = await codec.getNextFrame();
          frame.image.dispose();
        } finally {
          codec.dispose();
        }
      } finally {
        descriptor.dispose();
      }
    } catch (_) {
      throw const FormatException('原图无法解码');
    } finally {
      buffer.dispose();
    }
  }

  Future<String> checksum(File file) async =>
      (await sha256.bind(file.openRead()).first).toString();
  Future<void> _write(File target, String text) async {
    final temp = File('${target.path}.tmp');
    if (await FileSystemEntity.isLink(temp.path)) throw StateError('无效的临时文件');
    await temp.writeAsString(text, flush: true);
    await temp.rename(target.path);
  }

  @override
  Future<List<Download>> list(String server) async {
    final result = <Download>[];
    final dir = await folder(server);
    await for (final child in dir.list(followLinks: false)) {
      if (child is! Directory) continue;
      final key = child.path.split(Platform.pathSeparator).last;
      if (!RegExp(r'^\d+-\d+-[a-f0-9]{64}$').hasMatch(key)) continue;
      final items = <ImageItem>[];
      var bytes = 0;
      await for (final item in child.list(followLinks: false)) {
        if (item is File) bytes += await item.length();
      }
      final parts = key.split('-');
      String title = '未完成下载', name = '请重新下载或清理';
      int? revision;
      try {
        final manifest = File(
          '${child.path}${Platform.pathSeparator}chapter.json',
        );
        if (await FileSystemEntity.isLink(manifest.path)) {
          throw const FormatException();
        }
        final json = jsonDecode(await manifest.readAsString());
        title = json['title'];
        name = json['name'];
        revision = json['revision'];
        final pages = json['pages'] as List;
        if (pages.isEmpty ||
            digest(
                  jsonEncode([
                    for (final page in pages) [page['id'], page['source']],
                  ]),
                ) !=
                parts.last) {
          throw const FormatException();
        }
        for (final page in pages) {
          final id = page['id'] as int;
          final file = File('${child.path}${Platform.pathSeparator}$id.img');
          if (await FileSystemEntity.isLink(file.path) ||
              await checksum(file) != page['hash']) {
            throw const FormatException();
          }
          if (json['decoded'] != true) await _verifyFrame(file);
          items.add(
            ImageItem(
              id: id,
              filename: page['filename'],
              pageNumber: items.length,
              url: file.path,
              width: page['width'],
              height: page['height'],
            ),
          );
        }
      } catch (_) {
        items.clear();
      }
      result.add(
        Download(
          key: key,
          comicId: int.parse(parts.first),
          chapterId: int.parse(parts[1]),
          title: title,
          name: name,
          images: items,
          bytes: bytes,
          revision: revision,
        ),
      );
    }
    return result;
  }

  @override
  Future<void> remove(String server, String key) async {
    if (busy || !RegExp(r'^\d+-\d+-[a-f0-9]{64}$').hasMatch(key)) {
      throw StateError('下载任务忙或标识无效');
    }
    final parent = await folder(server);
    final dir = Directory('${parent.path}${Platform.pathSeparator}$key');
    if (await FileSystemEntity.isLink(dir.path)) throw StateError('无效的下载目录');
    await for (final file in dir.list(followLinks: false)) {
      if (file is File &&
          RegExp(
            r'^(chapter\.json|\d+\.(img|hash))(\.tmp)?$',
          ).hasMatch(file.path.split(Platform.pathSeparator).last)) {
        await file.delete();
      }
    }
    await dir.delete();
  }

  @override
  Future<void> save(
    String server,
    Download chapter,
    bool Function() cancelled,
    void Function(int) progress,
    Future<List<ImageItem>> Function() verify,
  ) async {
    if (busy || chapter.images.isEmpty) throw StateError('任务忙或章节为空');
    busy = true;
    final client = createClient();
    try {
      final parent = await folder(server);
      final version = fingerprint(chapter.images);
      final key = '${chapter.comicId}-${chapter.chapterId}-$version';
      final dir = Directory('${parent.path}${Platform.pathSeparator}$key');
      await dir.create();
      if (await FileSystemEntity.isLink(dir.path)) throw StateError('下载目录无效');
      var used = 0;
      await for (final f in parent.list(recursive: true, followLinks: false)) {
        if (f is File &&
            (f.path.endsWith('.img') || f.path.endsWith('.img.tmp'))) {
          used += await f.length();
        }
      }
      final pages = <Map<String, Object?>>[];
      for (final image in chapter.images) {
        if (cancelled()) throw StateError('已取消');
        final uri = Uri.parse(image.url);
        if (uri.origin != Uri.parse(server).origin ||
            !uri.path.startsWith('/static/')) {
          throw StateError('原图来源不匹配');
        }
        final file = File(
          '${dir.path}${Platform.pathSeparator}${image.id}.img',
        );
        final hash = File(
          '${dir.path}${Platform.pathSeparator}${image.id}.hash',
        );
        if (await FileSystemEntity.isLink(file.path) ||
            await FileSystemEntity.isLink(hash.path)) {
          throw StateError('无效文件');
        }
        String? checked;
        if (await file.exists() && await hash.exists()) {
          final stored = await hash.readAsString();
          final digest = await checksum(file);
          if (stored == 'decoded:$digest') checked = digest;
        }
        if (checked == null) {
          if (await file.exists()) {
            used -= await file.length();
            await file.delete();
          }
          final temp = File('${file.path}.tmp');
          if (await FileSystemEntity.isLink(temp.path)) {
            throw StateError('无效的临时文件');
          }
          if (await temp.exists()) {
            used -= await temp.length();
            await temp.delete();
          }
          final response = await client
              .send(http.Request('GET', uri)..followRedirects = false)
              .timeout(const Duration(seconds: 20));
          if (response.statusCode != 200 ||
              !(response.headers['content-type'] ?? '').startsWith('image/')) {
            throw StateError('原图下载失败');
          }
          try {
            final out = temp.openWrite();
            var bytes = 0;
            try {
              await out.addStream(
                response.stream.timeout(const Duration(seconds: 20)).map((
                  chunk,
                ) {
                  if (cancelled()) throw StateError('已取消');
                  bytes += chunk.length;
                  if (used + bytes > limit) {
                    throw const FileSystemException('超出下载限额');
                  }
                  return chunk;
                }),
              );
            } finally {
              await out.close();
            }
            if (bytes == 0 ||
                (response.contentLength != null &&
                    response.contentLength != bytes)) {
              throw StateError('传输不完整');
            }
            await _verifyFrame(temp);
            if (cancelled()) throw StateError('已取消');
            checked = await checksum(temp);
            await temp.rename(file.path);
            await _write(hash, 'decoded:$checked');
            used += bytes;
          } finally {
            if (await temp.exists()) await temp.delete();
          }
        }
        pages.add({
          'id': image.id,
          'filename': image.filename,
          'source': image.url,
          'width': image.width,
          'height': image.height,
          'hash': checked,
        });
        progress(pages.length);
      }
      if (cancelled() ||
          fingerprint(await verify()) != version ||
          cancelled()) {
        throw StateError('已取消或原图版本已变化');
      }
      await _write(
        File('${dir.path}${Platform.pathSeparator}chapter.json'),
        jsonEncode({
          'title': chapter.title,
          'name': chapter.name,
          'revision': chapter.revision,
          'decoded': true,
          'pages': pages,
        }),
      );
    } finally {
      client.close();
      busy = false;
    }
  }
}
