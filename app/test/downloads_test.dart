import 'dart:io';
import 'dart:convert';

import 'package:comic/services/downloads.dart';
import 'package:comic/services/downloads_io.dart';
import 'package:comic/models/image_item.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  test('无效图片数据不能标记为整章下载成功', () async {
    final d = await Directory.systemTemp.createTemp('review-comic-');
    addTearDown(() => d.delete(recursive: true));
    const server = 'http://example.com';
    final disk = DiskDownloads(
      root: () async => d,
      createClient: () => MockClient(
        (r) async => http.Response.bytes(
          [1, 2, 3],
          200,
          headers: {'content-type': 'image/png'},
        ),
      ),
    );
    const chapter = Download(
      key: '',
      comicId: 1,
      chapterId: 1,
      title: 'a',
      name: 'b',
      bytes: 0,
      images: [
        ImageItem(
          id: 1,
          filename: 'a.png',
          pageNumber: 0,
          url: 'http://example.com/static/a.png?v=1',
        ),
      ],
    );
    await expectLater(
      disk.save(
        server,
        chapter,
        () => false,
        (_) {},
        () async => chapter.images,
      ),
      throwsFormatException,
    );
    final result = (await disk.list(server)).single;

    expect(result.images, isEmpty);
  });

  test('声明长度大于实际响应时不发布章节', () async {
    final d = await Directory.systemTemp.createTemp('comic-short-');
    addTearDown(() => d.delete(recursive: true));
    final store = DiskDownloads(
      root: () async => d,
      createClient: () => MockClient.streaming(
        (req, stream) async => http.StreamedResponse(
          Stream.value([1, 2, 3]),
          200,
          contentLength: 8,
          headers: {'content-type': 'image/png'},
        ),
      ),
    );
    const server = 'http://example.com';
    const chapter = Download(
      key: '',
      comicId: 1,
      chapterId: 1,
      title: '书',
      name: '章',
      bytes: 0,
      images: [
        ImageItem(
          id: 1,
          filename: 'a.png',
          pageNumber: 0,
          url: '$server/static/a.png?v=1',
        ),
      ],
    );
    await expectLater(
      store.save(
        server,
        chapter,
        () => false,
        (_) {},
        () async => chapter.images,
      ),
      throwsA(isA<StateError>().having((e) => e.message, '原因', '传输不完整')),
    );
    expect((await store.list(server)).single.images, isEmpty);
  });
  test('按服务器隔离，取消可续传，版本漂移和容量不足不发布，损坏后能重下并单独删除', () async {
    final dir = await Directory.systemTemp.createTemp(
      'comic-store-${'x' * 72}',
    );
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
    final replacement = Download(
      key: '',
      comicId: 1,
      chapterId: 2,
      title: '书',
      name: '章',
      bytes: 0,
      images: [
        ...images.take(1),
        const ImageItem(
          id: 2,
          filename: '2.png',
          pageNumber: 1,
          url: '$url/static/2.png?v=2',
        ),
      ],
    );
    await expectLater(
      store().save(
        url,
        item,
        () => false,
        (_) {},
        () async => replacement.images,
      ),
      throwsStateError,
    );
    await store().save(
      url,
      replacement,
      () => false,
      (_) {},
      () async => replacement.images,
    );
    final versions = await store().list(url);
    expect(versions, hasLength(2));
    expect(versions.every((item) => item.images.length == 2), isTrue);
    await store().remove(
      url,
      versions.firstWhere((d) => d.key != downloaded.key).key,
    );
    await store().remove(url, downloaded.key);
    expect(await store().list(url), isEmpty);
    await expectLater(store().remove(url, '..'), throwsStateError);
  });
}
