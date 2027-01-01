import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:comic/models/comic.dart';
import 'package:comic/models/pending_reading_progress.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:comic/providers/reading_progress_provider.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/progress_lifecycle_provider.dart';
import 'package:comic/providers/server_provider.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/services/progress_storage_io.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'helpers/progress_storage.dart';

const origin = 'http://example.com';
ReadingProgressEntry position(int page, {String url = origin, int id = 1}) =>
    ReadingProgressEntry(
      comic: Comic(id: id, title: '漫画', serverUrl: url),
      chapterId: 10,
      chapterTitle: '章节',
      pageNumber: page,
    );

class ProgressClient extends ApiClient {
  ProgressClient({super.baseUrl = origin, super.generation = 0});
  final pages = <int>[];
  final revisions = <int, int>{};
  bool fail = false;
  final failPages = <int>{};
  Completer<void>? blocked;
  @override
  Future<int> getProgressRevision(int comicId) async => revisions[comicId] ?? 0;

  @override
  Future<void> updateProgress({
    required int comicId,
    required int chapterId,
    required int pageNumber,
    required int expectedRevision,
    int? imageId,
  }) async {
    pages.add(pageNumber);
    await blocked?.future;
    if (fail || failPages.contains(pageNumber)) throw StateError('断网');
    if (expectedRevision != (revisions[comicId] ?? 0)) {
      throw StateError('版本冲突');
    }
    revisions[comicId] = expectedRevision + 1;
  }
}

ProviderContainer container(MemoryProgressStorage storage) => ProviderContainer(
  overrides: [
    progressStorageProvider.overrideWithValue(storage),
    serverSessionProvider.overrideWith(
      () => ServerSessionNotifier(initialUrl: origin),
    ),
  ],
);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  test('服务端确认软删除后隐藏本机断点，离线保留隐藏，恢复后重新展示', () async {
    var deleted = true;
    var offline = false;
    final client = ApiClient(
      baseUrl: origin,
      generation: 0,
      client: MockClient((request) async {
        if (offline) throw http.ClientException('断网');
        return http.Response(
          jsonEncode({
            'code': 0,
            'data': [],
            'deletedComicIds': deleted ? [1] : [],
          }),
          200,
        );
      }),
    );
    final storage = MemoryProgressStorage();
    final c = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(storage),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        apiClientProvider.overrideWithValue(client),
      ],
    );
    addTearDown(c.dispose);
    final sub = c.listen(recentReadingWithLocalProvider, (_, _) {});
    addTearDown(sub.close);
    await c.read(readingProgressQueueProvider.notifier).record(position(4));
    await c.read(recentReadingProvider.future);
    expect(await c.read(recentReadingWithLocalProvider.future), isEmpty);
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.entry.pageNumber,
      4,
    );
    offline = true;
    c.invalidate(recentReadingProvider);
    try {
      await c.read(recentReadingProvider.future);
    } catch (_) {}
    expect(await c.read(recentReadingWithLocalProvider.future), isEmpty);
    expect(c.read(readingProgressQueueProvider).requireValue, hasLength(1));
    offline = false;
    deleted = false;
    c.invalidate(recentReadingProvider);
    await c.read(recentReadingProvider.future);
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      4,
    );
    expect(c.read(readingProgressQueueProvider).requireValue, hasLength(1));
  });
  test('最近阅读切换来源后等待与失败均不显示旧来源，当前本机记录仍可续读', () async {
    final nextRemote = Completer<List<ReadingProgressEntry>>();
    final c = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        recentReadingProvider.overrideWith((ref) {
          final url = ref.watch(serverSessionProvider).url;
          return url == origin
              ? Future.value([position(2)])
              : nextRemote.future;
        }),
      ],
    );
    addTearDown(c.dispose);
    final sub = c.listen(currentRecentReadingWithLocalProvider, (_, _) {});
    addTearDown(sub.close);
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      2,
    );
    await c.read(serverSessionProvider.notifier).save('http://next.test');
    expect(c.read(currentRecentReadingWithLocalProvider).value, isNull);
    final failed = expectLater(
      c.read(recentReadingWithLocalProvider.future),
      throwsException,
    );
    nextRemote.completeError(Exception('新来源离线'));
    await failed;
    expect(c.read(currentRecentReadingWithLocalProvider).value, isNull);
    expect(c.read(currentRecentReadingWithLocalProvider).hasError, isTrue);
    await c
        .read(readingProgressQueueProvider.notifier)
        .record(position(8, url: 'http://next.test'));
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      8,
    );
    expect(
      c
          .read(currentRecentReadingWithLocalProvider)
          .value!
          .single
          .comic
          .serverUrl,
      'http://next.test',
    );
  });

  test('并发同步合并，旧版本确认不删除上传中的新位置', () async {
    final c = container(MemoryProgressStorage());
    addTearDown(c.dispose);
    final client = ProgressClient()..blocked = Completer<void>();
    addTearDown(client.close);
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.record(position(1));
    final upload = queue.sync(client);
    expect(identical(upload, queue.sync(client)), isTrue);
    while (client.pages.isEmpty) {
      await Future<void>.delayed(Duration.zero);
    }
    await queue.record(position(2));
    client.blocked!.complete();
    await upload;
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.entry.pageNumber,
      2,
    );
    await queue.sync(client);
    expect(client.pages, [1, 2]);
    expect(c.read(readingProgressQueueProvider).requireValue, isEmpty);
  });

  test('A→B→A 后旧会话不能确认删除断点，新会话才补传', () async {
    final c = container(MemoryProgressStorage());
    addTearDown(c.dispose);
    final queue = c.read(readingProgressQueueProvider.notifier);
    final old = ProgressClient()..blocked = Completer<void>();
    addTearDown(old.close);
    await queue.record(position(3));
    final upload = queue.sync(old);
    while (old.pages.isEmpty) {
      await Future<void>.delayed(Duration.zero);
    }
    final session = c.read(serverSessionProvider.notifier);
    await session.save('http://other.com');
    expect(c.read(localReadingProgressProvider(1)), isNull);
    await queue.record(position(7, url: 'http://other.com'));
    await session.save(origin);
    old.blocked!.complete();
    await upload;
    expect(c.read(readingProgressQueueProvider).requireValue.length, 2);
    final current = ProgressClient(generation: 2);
    addTearDown(current.close);
    await queue.sync(current);
    expect(current.pages, [3]);
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.serverUrl,
      'http://other.com',
    );
  });

  test('写入失败不发布未持久化位置，后续写入仍能重试', () async {
    final storage = MemoryProgressStorage();
    final c = container(storage);
    addTearDown(c.dispose);
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.record(position(1));
    storage.failWrite = true;
    await expectLater(queue.record(position(2)), throwsStateError);
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.entry.pageNumber,
      1,
    );
    storage.failWrite = false;
    await queue.record(position(2));
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.entry.pageNumber,
      2,
    );
  });

  test('原生文件替换与重新读取保留最后完成的写入', () async {
    final directory = await Directory.systemTemp.createTemp('comic-progress-');
    addTearDown(() => directory.delete(recursive: true));
    final storage = FileProgressStorage(directory: () async => directory);
    expect(await storage.read(), isNull);
    await storage.write('第一版');
    await storage.write('第二版');
    await File('${directory.path}/pending-reading-progress.json.tmp')
        .writeAsString('中断写入');
    expect(
      await FileProgressStorage(directory: () async => directory).read(),
      '第二版',
    );
    // 模拟停止客户端后独立备份，恢复到另一目录再由实际模型解析。
    final pending = PendingReadingProgress(entry: position(2), revision: 1001);
    await storage.write(
      jsonEncode({
        'version': 1,
        'entries': [pending.toJson()],
      }),
    );
    final backup = await File('${directory.path}/pending-reading-progress.json')
        .copy('${directory.path}/backup.json');
    await storage.write(jsonEncode({'version': 1, 'entries': []}));
    final restoredDirectory = await Directory('${directory.path}/restored')
        .create();
    await backup.copy(
      '${restoredDirectory.path}/pending-reading-progress.json',
    );
    final restored = jsonDecode(
      (await FileProgressStorage(directory: () async => restoredDirectory)
          .read())!,
    ) as Map<String, dynamic>;
    expect(restored['version'], 1);
    final recovered = PendingReadingProgress.fromJson(
      (restored['entries'] as List).single as Map<String, dynamic>,
    );
    expect(recovered.key, pending.key);
    expect(recovered.position, pending.position);
    expect(recovered.revision, 1001);
  });

  test('最近阅读合并去重后只显示前 10 本，保留完整进度', () async {
    final remote = [for (var id = 12; id > 0; id--) position(1, id: id)];
    final c = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        recentReadingProvider.overrideWith((ref) async => remote),
      ],
    );
    addTearDown(c.dispose);
    final sub = c.listen(recentReadingListProvider, (_, _) {});
    addTearDown(sub.close);
    Future<List<int>> recentIds() async {
      await c.read(recentReadingWithLocalProvider.future);
      final entries = c.read(recentReadingListProvider)!;
      return entries.map((entry) => entry.comic.id).toList();
    }

    expect(await recentIds(), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.record(position(2, id: 10));
    await queue.record(position(3, id: 1));
    expect(await recentIds(), [1, 10, 12, 11, 9, 8, 7, 6, 5, 4]);
    final all = await c.read(recentReadingWithLocalProvider.future);
    expect(all, hasLength(12));
    expect(all.singleWhere((e) => e.comic.id == 3).pageNumber, 1);
  });

  test('本机位置覆盖远端且翻页不重新 GET，确认后恢复远端权威', () async {
    var requests = 0;
    final c = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        recentReadingProvider.overrideWith((ref) async {
          requests++;
          return [position(9)];
        }),
      ],
    );
    addTearDown(c.dispose);
    final sub = c.listen(recentReadingWithLocalProvider, (_, _) {});
    addTearDown(sub.close);
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      9,
    );
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.record(position(1));
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      1,
    );
    await queue.record(position(2));
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      2,
    );
    expect(requests, 1);
    final client = ProgressClient();
    addTearDown(client.close);
    await queue.sync(client);
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      9,
    );
  });

  test('远端未响应时本机待传记录已可续读', () async {
    final remote = Completer<List<ReadingProgressEntry>>();
    final c = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        recentReadingProvider.overrideWith((ref) => remote.future),
      ],
    );
    addTearDown(c.dispose);
    await c.read(readingProgressQueueProvider.notifier).record(position(4));
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      4,
    );
    remote.completeError(StateError('断网'));
    await Future<void>.delayed(Duration.zero);
    expect(
      (await c.read(recentReadingWithLocalProvider.future)).single.pageNumber,
      4,
    );
  });

  testWidgets('断网保存的断点在重启时自动补传，确认后清空', (tester) async {
    final storage = MemoryProgressStorage();
    final previous = container(storage);
    final offline = ProgressClient()..fail = true;
    addTearDown(offline.close);
    final queue = previous.read(readingProgressQueueProvider.notifier);
    await queue.record(position(6));
    await queue.sync(offline);
    expect(offline.pages, [6]);
    previous.dispose();

    final client = ProgressClient();
    addTearDown(client.close);
    final c = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(storage),
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        apiClientProvider.overrideWithValue(client),
      ],
    );
    addTearDown(c.dispose);
    c.read(progressLifecycleProvider);
    await tester.pumpAndSettle();
    expect(client.pages, [6]);
    expect(c.read(readingProgressQueueProvider).requireValue, isEmpty);
  });

  test('启动时读取失败恢复后可以重新保存', () async {
    final storage = MemoryProgressStorage()..failRead = true;
    final c = container(storage);
    addTearDown(c.dispose);
    await expectLater(
      c.read(readingProgressQueueProvider.future),
      throwsStateError,
    );
    storage.failRead = false;
    await c.read(readingProgressQueueProvider.notifier).record(position(4));
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.entry.pageNumber,
      4,
    );
  });

  test('旧上传失败不标记新页，同一本书的新失败只在对应服务器显示', () async {
    final c = container(MemoryProgressStorage());
    addTearDown(c.dispose);
    final queue = c.read(readingProgressQueueProvider.notifier);
    final client = ProgressClient()
      ..fail = true
      ..blocked = Completer<void>();
    addTearDown(client.close);
    await queue.record(position(1));
    final upload = queue.sync(client);
    while (client.pages.isEmpty) {
      await Future<void>.delayed(Duration.zero);
    }
    await queue.record(position(2));
    client.blocked!.complete();
    await upload;
    expect(c.read(progressSyncFailedProvider(1)), isFalse);
    await queue.sync(client);
    expect(c.read(progressSyncFailedProvider(1)), isTrue);
    final session = c.read(serverSessionProvider.notifier);
    await session.save('http://other.com');
    await queue.record(position(2, url: 'http://other.com'));
    expect(c.read(progressSyncFailedProvider(1)), isFalse);
    await session.save(origin);
    expect(c.read(progressSyncFailedProvider(1)), isTrue);
    final current = ProgressClient(generation: 2);
    addTearDown(current.close);
    await queue.sync(current);
    expect(c.read(progressSyncFailedProvider(1)), isFalse);
    expect(current.pages, [2]);
  });

  test('单本补传失败不妨碍其他漫画确认', () async {
    final c = container(MemoryProgressStorage());
    addTearDown(c.dispose);
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.record(position(1));
    await queue.record(
      const ReadingProgressEntry(
        comic: Comic(id: 2, title: '第二本', serverUrl: origin),
        chapterId: 20,
        chapterTitle: '第二章',
        pageNumber: 2,
      ),
    );
    final client = ProgressClient()..failPages.add(1);
    addTearDown(client.close);
    await queue.sync(client);
    expect(client.pages, [1, 2]);
    expect(c.read(progressSyncFailedProvider(1)), isTrue);
    expect(c.read(progressSyncFailedProvider(2)), isFalse);
    expect(
      c.read(readingProgressQueueProvider).requireValue.single.entry.comic.id,
      1,
    );
  });

  test('离线第20页不能覆盖第80页，重启后仍可主动选择回看', () async {
    final storage = MemoryProgressStorage();
    final original = container(storage);
    await original
        .read(readingProgressQueueProvider.notifier)
        .record(
          const ReadingProgressEntry(
            comic: Comic(id: 1, title: '漫画', serverUrl: origin),
            chapterId: 10,
            chapterTitle: '章节',
            pageNumber: 19,
            baseRevision: 1,
            imageId: 12,
          ),
        );
    original.dispose();
    final c = container(storage);
    addTearDown(c.dispose);
    final writes = <int>[];
    final client = ApiClient(
      baseUrl: origin,
      generation: 0,
      client: MockClient((request) async {
        if (request.method == 'GET') {
          return http.Response(
            jsonEncode({
              'code': 0,
              'data': {
                'comicId': 1,
                'revision': 2,
                'position': {'chapterId': 10, 'pageNumber': 79, 'imageId': 72},
              },
            }),
            200,
          );
        }
        final body = jsonDecode(request.body);
        expect(body['expectedRevision'], 2);
        writes.add(body['pageNumber'] as int);
        return http.Response(
          jsonEncode({
            'code': 0,
            'data': {...body as Map, 'comicId': 1, 'revision': 3},
          }),
          200,
        );
      }),
    );
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.sync(client);
    expect(writes, isEmpty);
    final pending = c.read(localReadingProgressProvider(1))!;
    expect(pending.baseline, 1);
    expect(c.read(progressSyncFailedProvider(1)), isFalse);
    await queue.resolve(client, pending, 2, local: true);
    expect(writes, [19]);
    expect(c.read(localReadingProgressProvider(1)), isNull);
  });

  test('无基准不盲写，重复冲突要重新核对，采用远端和响应丢失均无需再次提交', () async {
    final c = container(MemoryProgressStorage());
    addTearDown(c.dispose);
    final queue = c.read(readingProgressQueueProvider.notifier);
    var rev = 2, remotePage = 79, writes = 0;
    final client = ApiClient(
      baseUrl: origin,
      generation: 0,
      client: MockClient((req) async {
        if (req.method == 'PUT') {
          writes++;
          remotePage = jsonDecode(req.body)['pageNumber'];
          rev++;
          throw http.ClientException('响应丢失');
        }
        return http.Response(
          jsonEncode({
            'code': 0,
            'data': {
              'comicId': 1,
              'revision': rev,
              'position': {
                'chapterId': 10,
                'pageNumber': remotePage,
                'imageId': null,
              },
            },
          }),
          200,
        );
      }),
    );
    addTearDown(client.close);
    await queue.record(position(19));
    await queue.sync(client);
    final pending = c.read(localReadingProgressProvider(1))!;
    expect(writes, 0);
    rev++;
    await expectLater(
      queue.resolve(client, pending, 2, local: false),
      throwsStateError,
    );
    expect(c.read(localReadingProgressProvider(1)), pending);
    await queue.resolve(client, pending, 3, local: false);
    expect(c.read(localReadingProgressProvider(1)), isNull);
    expect(writes, 0);
    // 用户从已核对的版本 3 主动翻页。
    await queue.record(
      const ReadingProgressEntry(
        comic: Comic(id: 1, title: '漫画', serverUrl: origin),
        chapterId: 10,
        chapterTitle: '章节',
        pageNumber: 20,
        baseRevision: 3,
      ),
    );
    await queue.sync(client);
    expect(c.read(localReadingProgressProvider(1)), isNotNull);
    await queue.sync(client);
    expect(writes, 1);
    expect(c.read(localReadingProgressProvider(1)), isNull);
  });

  test('采用远端后重新打开早期下载不允许旧版本直接覆盖较新进度', () async {
    const origin = 'http://example.com';
    var writes = 0;
    final client = ApiClient(
      baseUrl: origin,
      generation: 0,
      client: MockClient((req) async {
        if (req.method == 'GET') {
          return http.Response(
            '{"code":0,"data":{"comicId":1,"revision":2,"position":{"chapterId":10,"pageNumber":79,"imageId":72}}}',
            200,
          );
        }
        writes++;
        return http.Response(
          '{"code":0,"data":{"comicId":1,"revision":3,"chapterId":10,"pageNumber":19,"imageId":12}}',
          200,
        );
      }),
    );
    final c = ProviderContainer(
      overrides: [
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        apiClientProvider.overrideWithValue(client),
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
      ],
    );
    addTearDown(c.dispose);
    final q = c.read(readingProgressQueueProvider.notifier);
    const stale = ReadingProgressEntry(
      comic: Comic(id: 1, title: 'book', serverUrl: origin),
      chapterId: 10,
      chapterTitle: 'c',
      pageNumber: 19,
      imageId: 12,
      baseRevision: 1,
    );
    await q.record(stale);
    await q.sync(client);
    expect(writes, 0);
    await q.resolve(
      client,
      c.read(localReadingProgressProvider(1))!,
      2,
      local: false,
    );
    expect(c.read(localReadingProgressProvider(1)), isNull);
    await q.record(stale);
    await q.sync(client);

    expect(writes, 0);
  });

  test('损坏的单条断点不丢弃其他已保存位置', () async {
    final storage = MemoryProgressStorage();
    final previous = container(storage);
    await previous
        .read(readingProgressQueueProvider.notifier)
        .record(position(8));
    previous.dispose();
    final saved = jsonDecode(storage.contents!) as Map<String, dynamic>;
    (saved['entries'] as List).add({'comic': '损坏数据'});
    storage.contents = jsonEncode(saved);
    final c = container(storage);
    addTearDown(c.dispose);
    expect(
      (await c.read(readingProgressQueueProvider.future))
          .single
          .entry
          .pageNumber,
      8,
    );
  });
}
