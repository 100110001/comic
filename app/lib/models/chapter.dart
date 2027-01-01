class Chapter {
  final int id;
  final String title;
  final int sortOrder;
  final int? imageCount;
  final String? previewUrl;

  const Chapter({
    required this.id,
    required this.title,
    required this.sortOrder,
    this.imageCount,
    this.previewUrl,
  });

  factory Chapter.fromJson(Map<String, dynamic> j) => Chapter(
    id: j['id'],
    title: j['title'],
    sortOrder: j['sortOrder'] ?? j['sort_order'] ?? 0,
    imageCount: j['imageCount'] as int?,
    previewUrl: j['previewUrl'] as String?,
  );
}
