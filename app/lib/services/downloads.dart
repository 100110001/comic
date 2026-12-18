import '../models/image_item.dart';
import 'downloads_stub.dart'
    if (dart.library.io) 'downloads_io.dart'
    as platform;
export 'downloads_stub.dart'
    if (dart.library.io) 'downloads_io.dart'
    show localImage;

class Download {
  const Download({
    required this.key,
    required this.comicId,
    required this.title,
    required this.chapterId,
    required this.name,
    required this.images,
    required this.bytes,
    this.revision,
  });
  final String key, title, name;
  final int comicId, chapterId, bytes;
  final int? revision;
  final List<ImageItem> images;
}

abstract class Downloads {
  Future<List<Download>> list(String server);
  Future<void> remove(String server, String key);
  Future<void> save(
    String server,
    Download chapter,
    bool Function() cancelled,
    void Function(int) progress,
    Future<List<ImageItem>> Function() verify,
  );
}

final Downloads? downloads = platform.createDownloads();
