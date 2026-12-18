import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../services/downloads.dart';
import '../models/pending_reading_progress.dart';
import '../providers/server_provider.dart';
import '../providers/reading_progress_provider.dart';
import '../providers/personal_library.dart';
import 'reader_screen.dart';

// 旧快照的未知基准也要保留，不能借用另一份下载的较新版本。
({int? revision, int? page, int? image}) offlineStart(
  Download d,
  PendingReadingProgress? pending,
  Notes? last,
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

final downloadStoreProvider = Provider<Downloads>((_) => downloads!);
final _saved = FutureProvider.autoDispose<List<Download>>(
  (ref) => ref
      .watch(downloadStoreProvider)
      .list(ref.watch(serverSessionProvider).url),
  retry: (_, _) => null,
);

class DownloadsScreen extends ConsumerWidget {
  const DownloadsScreen({super.key});
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final url = ref.watch(serverSessionProvider).url;
    final state = ref.watch(_saved);
    return Scaffold(
      appBar: AppBar(
        title: const Text('离线章节'),
        actions: [
          IconButton(
            tooltip: '重新检查',
            onPressed: () => ref.invalidate(_saved),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: state.when(
        skipLoadingOnRefresh: false,
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, _) => const Center(child: Text('无法读取下载目录，请重试')),
        data: (items) => ListView(
          children: [
            ListTile(
              title: Text(
                '本服务器 · ${(items.fold<int>(0, (total, d) => total + d.bytes) / 1048576).toStringAsFixed(1)} MB / 1024 MB',
              ),
              subtitle: const Text('在阅读设置中下载当前章节。不同文件版本分开保存，删除只清理本机副本。'),
            ),
            for (final d in items)
              ListTile(
                leading: Icon(
                  d.images.isEmpty
                      ? Icons.warning_amber
                      : Icons.offline_pin_outlined,
                ),
                title: Text(d.title),
                subtitle: Text(
                  '${d.name} · ${d.images.isEmpty ? "不完整，需重试" : "${d.images.length} 页"} · ${(d.bytes / 1048576).toStringAsFixed(1)} MB · ${d.key.substring(d.key.length - 6)}',
                ),
                onTap: d.images.isEmpty
                    ? null
                    : () async {
                        final pending = await ref.read(
                          readingProgressQueueProvider.future,
                        );
                        if (!context.mounted ||
                            url != ref.read(serverSessionProvider).url) {
                          return;
                        }
                        final p = pending
                            .where(
                              (e) =>
                                  e.serverUrl == url &&
                                  e.entry.comic.id == d.comicId &&
                                  e.entry.chapterId == d.chapterId,
                            )
                            .firstOrNull;
                        final library = await ref.read(
                          personalProvider(url).future,
                        );
                        if (!context.mounted ||
                            url != ref.read(serverSessionProvider).url) {
                          return;
                        }
                        final last = library.book(
                          d.comicId,
                        )['offline:${d.chapterId}'];
                        final start = offlineStart(d, p, last);
                        Navigator.push(
                          context,
                          MaterialPageRoute(
                            builder: (_) => ReaderScreen(
                              comicId: d.comicId,
                              chapterId: d.chapterId,
                              title: d.title,
                              offline: d,
                              initialRevision: start.revision,
                              initialPage: start.page,
                              initialImageId: start.image,
                            ),
                          ),
                        );
                      },
                trailing: IconButton(
                  tooltip: '删除本机下载',
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () async {
                    final ok = await showDialog<bool>(
                      context: context,
                      builder: (ctx) => AlertDialog(
                        title: Text('删除本机的「${d.name}」？'),
                        content: const Text('保留阅读进度、书签和服务器原图。'),
                        actions: [
                          TextButton(
                            onPressed: () => Navigator.pop(ctx),
                            child: const Text('取消'),
                          ),
                          TextButton(
                            onPressed: () => Navigator.pop(ctx, true),
                            child: const Text('删除'),
                          ),
                        ],
                      ),
                    );
                    if (ok != true || !context.mounted) return;
                    try {
                      await ref.read(downloadStoreProvider).remove(url, d.key);
                      if (context.mounted) ref.invalidate(_saved);
                    } catch (_) {
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(
                          const SnackBar(content: Text('清理失败，请重试')),
                        );
                      }
                    }
                  },
                ),
              ),
          ],
        ),
      ),
    );
  }
}
