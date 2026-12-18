import 'dart:io';
import 'dart:convert';
import 'package:comic/services/downloads.dart';
import 'package:comic/services/downloads_io.dart';
import 'package:comic/models/image_item.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('按服务器隔离，取消可续传，版本漂移和容量不足不发布，损坏后能重下并单独删除', () async {
    final dir = await Directory.systemTemp.createTemp('comic-store-');
    addTearDown(() => dir.delete(recursive: true));
    const url = 'http://example.com';
    final bytes = base64Decode(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    );
    var requests = 0;
    DiskDownloads store([int limit = 1024]) => DiskDownloads(
      root: () async => dir,
      limit: limit,
      createClient: () => MockClient((req) async {
        requests++;
        return http.Response.bytes(
          bytes,
          200,
          headers: {'content-type': 'image/png'},
        );
      }),
    );
    final images = [
      for (final i in [1, 2])
        ImageItem(
          id: i,
          filename: '$i.png',
          pageNumber: i - 1,
          url: '$url/static/$i.png?v=1',
        ),
    ];
    final item = Download(
      key: '',
      comicId: 1,
      chapterId: 2,
      title: '书',
      name: '章',
      images: images,
      bytes: 0,
      revision: 2,
    );
    var cancel = false;
    await expectLater(
      store(1).save(url, item, () => false, (_) {}, () async => images),
      throwsA(isA<FileSystemException>()),
    );
    expect((await store().list(url)).single.images, isEmpty);
    await expectLater(
      store().save(
        url,
        item,
        () => cancel,
        (_) => cancel = true,
        () async => images,
      ),
      throwsStateError,
    );
    expect((await store().list(url)).single.images, isEmpty);
    final before = requests;
    await expectLater(
      store().save(url, item, () => false, (_) {}, () async => []),
      throwsStateError,
    );
    expect(requests, before + 1);
    expect((await store().list(url)).single.images, isEmpty);
    await store().save(url, item, () => false, (_) {}, () async => images);
    expect(requests, before + 1);
    final downloaded = (await store().list(url)).single;
    expect(downloaded.images, hasLength(2));
    expect(downloaded.revision, 2);
    expect(await store().list('http://another.test'), isEmpty);
    await File(downloaded.images.first.url).writeAsString('损坏');
    expect((await store().list(url)).single.images, isEmpty);
    await store().save(url, item, () => false, (_) {}, () async => images);
    expect(requests, before + 2);
    expect((await store().list(url)).single.images, hasLength(2));
    await store().remove(url, downloaded.key);
    expect(await store().list(url), isEmpty);
    await expectLater(store().remove(url, '..'), throwsStateError);
  });
}
