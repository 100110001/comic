// Windows 隔离基线专用入口，运行方式见 docs/性能基线.md。
import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:comic/main.dart' show ComicApp;
import 'package:comic/models/update_info.dart';
import 'package:comic/providers/reading_progress_provider.dart';
import 'package:comic/providers/server_provider.dart';
import 'package:comic/providers/update_provider.dart';
import 'package:comic/screens/reader_screen.dart';
import 'package:comic/services/downloads.dart';
import 'package:comic/services/downloads_io.dart';
import 'package:comic/services/progress_storage_io.dart';
import 'package:comic/system_version.dart';
import 'package:comic/widgets/comic_card.dart';
import 'package:comic/widgets/reader_images.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

Iterable<Element> tree(Element element) sync* {
  yield element;
  final children = <Element>[];
  element.visitChildElements(children.add);
  for (final child in children) {
    yield* tree(child);
  }
}

Future<Element> findElement(bool Function(Element e) match, String name) async {
  for (var i = 0; i < 300; i++) {
    await WidgetsBinding.instance.endOfFrame.timeout(
      const Duration(seconds: 3),
    );
    final result = tree(WidgetsBinding.instance.rootElement!)
        .where(match)
        .firstOrNull;
    if (result != null) return result;
    await Future<void>.delayed(const Duration(milliseconds: 5));
  }
  throw StateError('等待超时 $name');
}

Future<Element> imageAt<T extends Widget>([int? page]) => findElement((e) {
  final widget = e.widget;
  if (widget is! RawImage || widget.image == null) return false;
  final owner = e.findAncestorWidgetOfExactType<T>();
  return owner != null &&
      (page == null || (owner as ReaderPageImage).page == page);
}, '图片 $T $page');

Future<void> main() async {
  final path = Platform.environment['COMIC_PROBE_DIR'];
  if (path == null) exit(2);
  final root = Directory(path);
  final marker = File('$path/origin.txt');
  final offline = marker.existsSync();
  final log = File('$path/${offline ? 'offline' : 'online'}.log');
  final watch = Stopwatch()..start();
  void record(String message) => log.writeAsStringSync(
    '${watch.elapsedMilliseconds} $message\n',
    mode: FileMode.append,
  );
  WidgetsFlutterBinding.ensureInitialized();
  FlutterError.onError = (error) {
    record('ERROR $error');
    exit(1);
  };
  final frames = <int>[];
  WidgetsBinding.instance.addTimingsCallback((batch) {
    for (final timing in batch) {
      frames.add(timing.totalSpan.inMicroseconds);
    }
  });
  try {
    final server = offline
        ? null
        : await HttpServer.bind(InternetAddress.loopbackIPv4, 0);
    final url = offline
        ? marker.readAsStringSync()
        : 'http://127.0.0.1:${server!.port}';
    if (!RegExp(r'^http://127\.0\.0\.1:\d+$').hasMatch(url)) {
      throw StateError('仅允许本机回环');
    }
    final file = File('$path/sample.png');
    final bytes = file.readAsBytesSync();
    if (server != null) {
      marker.writeAsStringSync(url);
      const book = {
        'id': 1,
        'title': '样本',
        'coverUrl': '/static/cover.png?v=1',
        'chapterCount': 1,
        'imageCount': 21,
      };
      server.listen((r) async {
        final endpoint = r.uri.path;
        record('GET $endpoint');
        final response = r.response;
        if (endpoint.startsWith('/static/')) {
          response.headers.contentType = ContentType('image', 'png');
          response.add(bytes);
        } else {
          response.headers.contentType = ContentType.json;
          final Object data = switch (endpoint) {
            '/update' => const UpdateInfo(
              latestVersion: '2.0.2',
              windowsUrl: 'https://example.invalid/test.exe',
            ).toJson(),
            '/api/health' => {
              'status': 'ok',
              'version': systemVersion,
              'minimumSupportedVersion': minimumSupportedVersion,
            },
            '/api/comics' => [book],
            '/api/comics/1' => {
              ...book,
              'chapters': [
                {'id': 1, 'title': '样本章'},
              ],
            },
            '/api/chapters/1/images' => [
              for (int i = 0; i < 21; i++)
                {
                  'id': i + 1,
                  'filename': '$i.png',
                  'pageNumber': i,
                  'width': 800,
                  'height': 1200,
                  'url': '/static/$i.png?v=1',
                },
            ],
            _ => [],
          };
          response.write(jsonEncode({'code': 0, 'total': 1, 'data': data}));
        }
        await response.close();
        record('SENT $endpoint');
      });
    }
    SharedPreferences.setMockInitialValues({});
    final disk = DiskDownloads(root: () async => root);
    final storage = FileProgressStorage(directory: () async => root);
    final container = ProviderContainer(
      overrides: [
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: url),
        ),
        progressStorageProvider.overrideWithValue(storage),
        appUpdateProvider.overrideWith(
          () => AppUpdateNotifier(
            version: () async => '2.0.2',
            fetch: () async {
              final res = await http.get(Uri.parse('$url/update'));
              return UpdateInfo.fromJson(jsonDecode(res.body)['data']);
            },
          ),
        ),
      ],
    );
    record('RUN ${bytes.length}');
    // 兼容性基线直接打开旧快照，正式应用没有下载入口。
    final snapshot = offline ? (await disk.list(url)).single : null;
    runApp(
      UncontrolledProviderScope(
        container: container,
        child: snapshot == null
            ? const ComicApp()
            : MaterialApp(
                home: ReaderScreen(
                  comicId: snapshot.comicId,
                  chapterId: snapshot.chapterId,
                  title: snapshot.title,
                  offline: snapshot,
                  initialRevision: snapshot.revision,
                ),
              ),
      ),
    );
    if (!offline) {
      final cover = await imageAt<ComicCard>();
      record('COVER');
      cover.findAncestorWidgetOfExactType<ComicCard>()!.onTap!();
      final button = await findElement(
        (e) => e.widget is Text && (e.widget as Text).data == '开始阅读',
        '开始阅读',
      );
      record('OPEN');
      FilledButton? start;
      button.visitAncestorElements((e) {
        if (e.widget is FilledButton) {
          start = e.widget as FilledButton;
          return false;
        }
        return true;
      });
      start!.onPressed!();
    }
    final first = await imageAt<ReaderPageImage>(0);
    record('FIRST');
    var next = first.findAncestorWidgetOfExactType<ReaderPagedView>()!;
    final times = <int>[];
    for (int i = 1; i < 21; i++) {
      final t = watch.elapsedMicroseconds;
      next.onNextPage();
      final image = await imageAt<ReaderPageImage>(i);
      times.add(watch.elapsedMicroseconds - t);
      next = image.findAncestorWidgetOfExactType<ReaderPagedView>()!;
    }
    record('PAGES $times RSS ${ProcessInfo.currentRss}');
    final queue = container.read(readingProgressQueueProvider.notifier);
    await queue.checkpointAndFlush();
    final pending = jsonDecode((await storage.read())!)['entries'].single;
    if (pending['pageNumber'] != 20 || pending['imageId'] != 21) {
      throw StateError('断点错误');
    }
    await Future<void>.delayed(const Duration(milliseconds: 1200));
    record(
      'FRAMES ${frames.length} OVER16 ${frames.where((f) => f > 16667).length}',
    );
    if (!offline) {
      final api = container.read(apiClientProvider);
      final images = await api.getChapterImages(1);
      final chapter = Download(
        key: '',
        comicId: 1,
        title: '样本',
        chapterId: 1,
        name: '样本章',
        images: images,
        bytes: 0,
        revision: 0,
      );
      await disk.save(
        url,
        chapter,
        () => false,
        (_) {},
        () => api.getChapterImages(1),
      );
      await storage.write('{"version":1,"entries":[]}');
    } else {
      final item = (await disk.list(url)).single;
      await disk.remove(url, item.key);
      if ((await disk.list(url)).isNotEmpty ||
          jsonDecode((await storage.read())!)['entries'].isEmpty) {
        throw StateError('离线清理失败');
      }
    }
    record('PASS');
    exit(0);
  } catch (e, s) {
    record('ERROR $e $s');
    exit(1);
  }
}
