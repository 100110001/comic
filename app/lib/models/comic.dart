import '../config.dart';

class Comic {
  final int id;
  final String title;
  final String? author;
  final String? coverPath;
  final String? coverResource;
  final int chapterCount;
  final int imageCount;
  final bool favorited;
  final DateTime? latestChapterAt;
  final String serverUrl;

  const Comic({
    required this.id,
    required this.title,
    this.author,
    this.coverPath,
    this.coverResource,
    this.chapterCount = 0,
    this.imageCount = 0,
    this.favorited = false,
    this.latestChapterAt,
    this.serverUrl = defaultServerUrl,
  });

  factory Comic.fromJson(
    Map<String, dynamic> j, {
    String serverUrl = defaultServerUrl,
  }) => Comic(
    id: j['id'],
    latestChapterAt: DateTime.tryParse(j['latestChapterAt'] ?? ''),
    title: j['title'],
    author: j['author'],
    coverPath: j['coverPath'] ?? j['cover_path'],
    coverResource: j['coverUrl'] is String ? j['coverUrl'] as String : null,
    chapterCount:
        int.tryParse(
          (j['chapterCount'] ?? j['chapter_count'])?.toString() ?? '0',
        ) ??
        0,
    imageCount:
        int.tryParse(
          (j['imageCount'] ?? j['image_count'])?.toString() ?? '0',
        ) ??
        0,
    favorited: j['favorited'] == true || j['favorited'] == 1,
    serverUrl: serverUrl,
  );

  Comic withFavorited(bool value) => Comic(
    id: id,
    latestChapterAt: latestChapterAt,
    title: title,
    author: author,
    coverPath: coverPath,
    coverResource: coverResource,
    chapterCount: chapterCount,
    imageCount: imageCount,
    favorited: value,
    serverUrl: serverUrl,
  );

  static String? staticUrl(String serverUrl, String? resource) {
    if (resource != null && resource.startsWith('/static/')) {
      final uri = Uri.tryParse(resource);
      if (uri != null &&
          !uri.hasAuthority &&
          uri.path.startsWith('/static/') &&
          uri.pathSegments
              .skip(1)
              .every(
                (part) =>
                    part.isNotEmpty &&
                    part != '.' &&
                    part != '..' &&
                    !part.contains('/') &&
                    !part.contains('\\'),
              )) {
        return Uri.parse('$serverUrl/').resolveUri(uri).toString();
      }
    }
    return null;
  }

  String? get coverUrl {
    final url = staticUrl(serverUrl, coverResource);
    if (url != null) return url;
    if (coverPath == null) return null;
    final rel = coverPath!
        .replaceAll('\\', '/')
        .replaceFirst(RegExp(r'^.*?/comic/'), '');
    final encoded = rel.split('/').map(Uri.encodeComponent).join('/');
    return Uri.parse('$serverUrl/').resolve('static/$encoded').toString();
  }
}
