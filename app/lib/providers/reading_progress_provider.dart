import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/pending_reading_progress.dart';
import '../models/reading_progress_entry.dart';
import '../services/api_client.dart';
import '../services/progress_storage.dart';
import 'comics_providers.dart';
import 'server_provider.dart';

final progressStorageProvider = Provider<ProgressStorage>(
  (ref) => createProgressStorage(),
);

final readingProgressQueueProvider =
    AsyncNotifierProvider<ReadingProgressQueue, List<PendingReadingProgress>>(
      ReadingProgressQueue.new,
    );

/// 存活于应用会话中，异步任务不依赖阅读页面的 WidgetRef。
class ReadingProgressQueue extends AsyncNotifier<List<PendingReadingProgress>> {
  Future<void> _writes = Future.value();
  Future<void> _uploads = Future.value();
  final _inFlight = <(String, int), Future<void>>{};
  int _revision = 0;

  /// 活跃阅读器提供当前位置；原生关闭和应用后台事件先完成此写入。
  Future<void> Function()? checkpointActiveReader;

  @override
  Future<List<PendingReadingProgress>> build() async {
    final contents = await ref.read(progressStorageProvider).read();
    final entries = <String, PendingReadingProgress>{};
    if (contents != null) {
      try {
        final json = jsonDecode(contents) as Map<String, dynamic>;
        if (json['version'] != 1) throw const FormatException('未知断点格式');
        for (final value in json['entries'] as List) {
          try {
            final entry = PendingReadingProgress.fromJson(
              value as Map<String, dynamic>,
            );
            if (normalizeServerUrl(entry.serverUrl) != entry.serverUrl) {
              continue;
            }
            final previous = entries[entry.key];
            if (previous == null || entry.revision > previous.revision) {
              entries[entry.key] = entry;
            }
            _revision = max(_revision, entry.revision);
          } catch (_) {
            // 单条损坏不妨碍其他断点恢复。
          }
        }
      } catch (_) {
        // 格式损坏时仍允许阅读，下一次有效保存重建本机队列。
      }
    }
    return entries.values.toList();
  }

  Future<void> _write(List<PendingReadingProgress> entries) async {
    await ref
        .read(progressStorageProvider)
        .write(
          jsonEncode({
            'version': 1,
            'entries': entries.map((p) => p.toJson()).toList(),
          }),
        );
    if (!ref.mounted) return;
    ref.read(_syncFailuresProvider.notifier).retainPending(entries);
    state = AsyncData(entries);
  }

  Future<void> _enqueue(Future<void> Function() action) {
    final operation = _writes.then((_) => action());
    _writes = operation.catchError((_) {});
    return operation;
  }

  Future<void> record(ReadingProgressEntry entry, {ProgressSession? session}) =>
      _enqueue(() async {
        if (state.hasError) ref.invalidateSelf();
        await future;
        if (!ref.mounted) return;
        final entries = state.requireValue;
        final key = '${entry.comic.serverUrl}\u0000${entry.comic.id}';
        final old = entries.where((p) => p.key == key).firstOrNull;
        if (old != null &&
            old.entry.chapterId == entry.chapterId &&
            old.entry.pageNumber == entry.pageNumber &&
            old.entry.imageId == entry.imageId) {
          return;
        }
        final baseline = old != null
            ? old.baseline
            : session?.confirmed ?? entry.baseRevision;
        _revision = max(_revision + 1, DateTime.now().microsecondsSinceEpoch);
        final pending = PendingReadingProgress(
          entry: entry,
          revision: _revision,
          baseline: baseline,
          session: session,
        );
        await _write([...entries.where((p) => p.key != key), pending]);
      });

  Future<void> checkpointAndFlush() async {
    await checkpointActiveReader?.call();
    await _writes;
  }

  bool _isCurrent(ApiClient client) =>
      ref.mounted &&
      ref.read(serverSessionProvider).generation == client.generation &&
      ref.read(serverSessionProvider).url == client.baseUrl;

  Future<void> sync(ApiClient client) {
    final key = (client.baseUrl, client.generation);
    final running = _inFlight[key];
    if (running != null) return running;
    final operation = _uploads.then((_) => _sync(client));
    _uploads = operation.catchError((_) {});
    _inFlight[key] = operation;
    // 用独立完成分支清理，不制造无人监听的异常 Future。
    operation.then(
      (_) => _inFlight.remove(key),
      onError: (Object error, StackTrace stack) {
        _inFlight.remove(key);
      },
    );
    return operation;
  }

  // 选择只对对话框展示的本机与远端版本有效。
  Future<void> resolve(
    ApiClient client,
    PendingReadingProgress pending,
    int revision, {
    required bool local,
  }) async {
    final id = pending.entry.comic.id;
    if (!_isCurrent(client) ||
        pending.serverUrl != client.baseUrl ||
        await client.getProgressRevision(id) != revision) {
      throw StateError('进度已变化');
    }
    await _enqueue(() async {
      if (!_isCurrent(client)) throw StateError('来源已切换');
      final entries = state.requireValue;
      if (!entries.contains(pending)) throw StateError('本机位置已变化');
      await _write([
        for (final p in entries)
          if (p != pending)
            p
          else if (local)
            PendingReadingProgress(
              entry: p.entry,
              revision: ++_revision,
              baseline: revision,
              session: p.session,
            ),
      ]);

      ref.invalidate(recentReadingProvider);
      ref.invalidate(comicDetailProvider(id));
    });
    if (local) await sync(client);
  }

  Future<void> _sync(ApiClient client) async {
    await future;
    await _writes;
    if (!_isCurrent(client)) return;
    final batch = state.requireValue
        .where((p) => p.serverUrl == client.baseUrl)
        .toList();
    for (final queued in batch) {
      if (!_isCurrent(client)) return;
      var pending = queued;
      ref.read(_syncFailuresProvider.notifier).clear(queued);
      late final int confirmed;
      try {
        final expectedRevision = await client.getProgressRevision(
          queued.entry.comic.id,
        );
        await _writes;
        if (!_isCurrent(client)) return;
        // 读取版本期间可能已保存新位置；只提交当前持久化断点。
        final latest = state.requireValue.where((p) => p.key == queued.key);
        if (latest.isEmpty) continue;
        pending = latest.first;
        final remote = client.serverPosition(pending.entry.comic.id);
        final same =
            remote != null &&
            remote.revision == expectedRevision &&
            remote.chapterId == pending.entry.chapterId &&
            remote.imageId == pending.entry.imageId &&
            (remote.pageNumber == pending.entry.pageNumber ||
                (remote.imageId != null &&
                    expectedRevision != pending.baseline));
        if (!same && remote != null && expectedRevision != pending.baseline) {
          // 无基准的旧断点同样保留，等待用户核对，不以当前版本盲写。
          continue;
        }
        confirmed = same ? expectedRevision : expectedRevision + 1;
        if (!same) {
          await client.updateProgress(
            comicId: pending.entry.comic.id,
            chapterId: pending.entry.chapterId,
            pageNumber: pending.entry.pageNumber,
            imageId: pending.entry.imageId,
            expectedRevision: expectedRevision,
          );
        }
      } catch (_) {
        // 包括版本冲突：保留最新断点，下次触发重新核对，不盲重放本轮快照。
        if (!_isCurrent(client)) return;
        if (state.requireValue.contains(pending)) {
          ref.read(_syncFailuresProvider.notifier).markFailed(pending);
        }
        continue;
      }
      if (!_isCurrent(client)) return;
      await _enqueue(() async {
        if (!_isCurrent(client)) return;
        final entries = state.requireValue;
        pending.session?.confirmed = confirmed;
        if (entries.any((p) => p.key == pending.key)) {
          await _write([
            for (final p in entries)
              if (p.key != pending.key)
                p
              else if (p.revision != pending.revision)
                PendingReadingProgress(
                  entry: p.entry,
                  revision: p.revision,
                  baseline: identical(p.session, pending.session)
                      ? confirmed
                      : p.baseline,
                  session: p.session,
                ),
          ]);
        }
        if (!_isCurrent(client)) return;
        ref.invalidate(recentReadingProvider);
        ref.invalidate(comicDetailProvider(pending.entry.comic.id));
      });
    }
  }
}

// 失败只属于当前会话中实际尝试过的断点，不写入本机存储。
final _syncFailuresProvider =
    NotifierProvider<_SyncFailures, Set<PendingReadingProgress>>(
      _SyncFailures.new,
    );

class _SyncFailures extends Notifier<Set<PendingReadingProgress>> {
  @override
  Set<PendingReadingProgress> build() => const {};

  void markFailed(PendingReadingProgress pending) =>
      state = {...state, pending};

  void clear(PendingReadingProgress pending) {
    if (state.contains(pending)) state = {...state}..remove(pending);
  }

  void retainPending(List<PendingReadingProgress> entries) {
    if (state.isEmpty) return;
    final remaining = state.intersection(entries.toSet());
    if (remaining.length != state.length) state = remaining;
  }
}

final progressSyncFailedProvider = Provider.family<bool, int>((ref, id) {
  final pending = ref.watch(localReadingProgressProvider(id));
  return ref.watch(_syncFailuresProvider).contains(pending);
});

final localReadingProgressProvider =
    Provider.family<PendingReadingProgress?, int>((ref, id) {
      final session = ref.watch(serverSessionProvider);
      final entries = ref.watch(readingProgressQueueProvider).value;
      for (final entry in entries ?? const <PendingReadingProgress>[]) {
        if (entry.serverUrl == session.url && entry.entry.comic.id == id) {
          return entry;
        }
      }
      return null;
    });

/// 远端查询仍独立缓存，本机位置变化只重新合并，不重新请求 API。
class RecentReadingWithLocal
    extends ServerQueryNotifier<List<ReadingProgressEntry>> {
  @override
  Future<List<ReadingProgressEntry>> build() {
    final client = ref.watch(apiClientProvider);
    return trackSource(client, () async {
      final url = ref.watch(serverSessionProvider).url;
      final local =
          (ref.watch(readingProgressQueueProvider).value ?? [])
              .where((p) => p.serverUrl == url)
              .toList()
            ..sort((a, b) => b.revision.compareTo(a.revision));
      final remoteState = ref.watch(recentReadingProvider);
      // 待同步断点无需等网络超时才可用于续读。
      if (local.isNotEmpty &&
          (currentSourceState.value == null || !remoteState.hasValue)) {
        return local
            .where((p) => !client.isComicDeleted(p.entry.comic.id))
            .map((p) => p.entry)
            .toList();
      }
      final remote = ref.watch(recentReadingProvider.future);
      try {
        final entries = await remote;
        final visibleLocal = local
            .where((p) => !client.isComicDeleted(p.entry.comic.id))
            .toList();
        final ids = visibleLocal.map((p) => p.entry.comic.id).toSet();
        return [
          ...visibleLocal.map((p) => p.entry),
          ...entries.where((p) => !ids.contains(p.comic.id)),
        ];
      } catch (_) {
        if (local.isNotEmpty) {
          return local
              .where((p) => !client.isComicDeleted(p.entry.comic.id))
              .map((p) => p.entry)
              .toList();
        }
        rethrow;
      }
    });
  }
}

final recentReadingWithLocalProvider =
    AsyncNotifierProvider<RecentReadingWithLocal, List<ReadingProgressEntry>>(
      RecentReadingWithLocal.new,
      retry: (_, _) => null,
    );

final currentRecentReadingWithLocalProvider =
    Provider<AsyncValue<List<ReadingProgressEntry>>>((ref) {
      ref.watch(recentReadingWithLocalProvider);
      ref.watch(apiClientProvider);
      return ref
          .read(recentReadingWithLocalProvider.notifier)
          .currentSourceState;
    });

// 只限制最近阅读的展示数量，保留完整的合并结果。
final recentReadingListProvider = Provider<List<ReadingProgressEntry>?>((ref) {
  final entries = ref.watch(currentRecentReadingWithLocalProvider).value;
  return entries?.take(10).toList(growable: false);
});
