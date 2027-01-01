import '../models/pending_reading_progress.dart';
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

// 旧快照的未知基准也要保留，不能借用另一份下载的较新版本。
({int? revision, int? page, int? image}) offlineStart(
  Download d,
  PendingReadingProgress? pending,
  Map<String, dynamic>? last,
) {
  if (pending != null) {
    return (
      revision: pending.baseline,
      page: pending.entry.pageNumber,
      image: pending.entry.imageId,
    );
  }
  if (last != null) {
    return (
      revision: last['baseline'] as int?,
      page: last['page'] as int?,
      image: last['image'] as int?,
    );
  }
  return (revision: d.revision, page: null, image: null);
}
