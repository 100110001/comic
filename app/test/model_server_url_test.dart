import 'package:comic/models/comic.dart';
import 'package:comic/models/image_item.dart';
import 'package:comic/models/pending_reading_progress.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('使用后端封面地址，收藏和本机断点保留编码与服务器来源', () {
    final comic = Comic.fromJson({
      'id': 1,
      'title': '漫画',
      'coverPath': '/comic/旧封面.jpg',
      'coverUrl': '/static/Books/01%20%23%2525.jpg',
    }, serverUrl: 'http://library.test:8888');
    const expected = 'http://library.test:8888/static/Books/01%20%23%2525.jpg';
    expect(comic.coverUrl, expected);
    expect(comic.withFavorited(true).coverUrl, expected);
    final pending = PendingReadingProgress(
      entry: ReadingProgressEntry(
        comic: comic,
        chapterId: 2,
        chapterTitle: '第一章',
        pageNumber: 0,
      ),
      revision: 1,
    );
    expect(
      PendingReadingProgress.fromJson(pending.toJson()).entry.comic.coverUrl,
      expected,
    );
  });

  test('外部地址和越界地址不覆盖兼容封面', () {
    for (final url in [
      '//other.test/x',
      'https://other.test/x',
      '/static/../api',
      '/static/%2F',
    ]) {
      final comic = Comic.fromJson({
        'id': 2,
        'title': '漫画',
        'coverUrl': url,
        'cover_path': '/comic/book/cover.jpg',
      }, serverUrl: 'http://library.test');
      expect(comic.coverUrl, 'http://library.test/static/book/cover.jpg');
    }
  });

  test('旧封面路径绑定响应服务器，收藏后仍正确编码保留字符', () {
    const filename = '第1話 #2 100%25 ? & +.jpg';
    final comic = Comic.fromJson({
      'id': 1,
      'title': '编码回归',
      'cover_path': 'D:\\Comics\\comic\\测试 #1\\$filename',
    }, serverUrl: 'http://new-server.test:9999');
    final uri = Uri.parse(comic.coverUrl!);
    expect(uri.host, 'new-server.test');
    expect(uri.port, 9999);
    expect(comic.withFavorited(true).coverUrl, comic.coverUrl);
    expect(uri.pathSegments, ['static', '测试 #1', filename]);
    expect(uri.hasFragment, isFalse);
    expect(uri.hasQuery, isFalse);
  });

  test('章节图片绑定响应服务器，保留版本且不二次编码', () {
    final image = ImageItem.fromJson({
      'id': 2,
      'filename': '#1 100%.jpg',
      'pageNumber': 0,
      'url': '/static/测试漫画/%23%31%20%31%30%30%25.jpg?v=123-456',
    }, serverUrl: 'https://new-server.test');
    final uri = Uri.parse(image.url);
    expect(uri.origin, 'https://new-server.test');
    expect(uri.pathSegments, ['static', '测试漫画', '#1 100%.jpg']);
    expect(uri.queryParameters['v'], '123-456');
    expect(uri.hasFragment, isFalse);
  });
}
