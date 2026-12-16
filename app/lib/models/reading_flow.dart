import 'dart:collection';

import 'image_item.dart';

/// 连续阅读中已加载的章节。列表索引从 0 开始，与图片原始页码无关。
class ReadingFlow {
  final _images = <ImageItem>[];
  final _chapterByPage = <int>[];
  final _chapters = <int, ({int start, List<ImageItem> images})>{};

  late final images = UnmodifiableListView(_images);

  void append(int chapter, List<ImageItem> pages) {
    assert(!_chapters.containsKey(chapter));
    _chapters[chapter] = (start: _images.length, images: pages);
    _images.addAll(pages);
    for (var i = 0; i < pages.length; i++) {
      _chapterByPage.add(chapter);
    }
  }

  int chapterAt(int page) => _chapterByPage[page];
  List<ImageItem> chapterImages(int chapter) => _chapters[chapter]!.images;
  int globalPage(int chapter, int page) => _chapters[chapter]!.start + page;
  int localPage(int page) => page - _chapters[chapterAt(page)]!.start;
}
