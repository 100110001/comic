import 'package:comic/screens/settings_screen.dart';
import 'package:comic/widgets/choice_strip.dart';
import 'package:comic/platform.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:comic/providers/settings_provider.dart';
import 'package:comic/providers/personal_library.dart';

import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:comic/models/chapter.dart';
import 'package:comic/models/comic.dart';
import 'package:comic/models/image_item.dart';
import 'package:comic/widgets/loading_placeholders.dart';
import 'package:comic/widgets/reader_images.dart';
import 'package:comic/widgets/side_panel.dart';
import 'package:comic/widgets/reader_progress_bar.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/reader_providers.dart';
import 'package:comic/providers/reading_progress_provider.dart';

import 'helpers/image_http.dart';
import 'helpers/material_finders.dart';
import 'helpers/progress_storage.dart';

import 'package:comic/providers/server_provider.dart';
import 'package:comic/screens/reader_screen.dart';
import 'package:comic/screens/home_screen.dart';
import 'package:comic/screens/detail_screen.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/services/downloads.dart';
import 'package:comic/services/downloads_io.dart' show DiskDownloads;
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:comic/theme.dart';
import 'package:comic/utils/display_image_provider.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> settleReader(WidgetTester tester) async {
  // 布局与延迟图片可能跨帧挂载。先等待真实首帧，再等待有限过渡；
  // 不能让假时钟一直等待首帧前的循环加载动效。
  for (var pass = 0; pass < 10; pass++) {
    await tester.pump();
    await tester.runAsync(() async {
      for (final element
          in find.byType(Image, skipOffstage: false).evaluate()) {
        final image = element.widget as Image;
        await precacheImage(image.image, element, onError: (error, stack) {});
      }
    });
    await tester.pump(const Duration(milliseconds: 200));
    if (pass >= 2 &&
        find
            .byType(ImageLoadingPlaceholder, skipOffstage: false)
            .evaluate()
            .isEmpty) {
      break;
    }
  }
  await tester.pumpAndSettle();
}

Future<void> openReaderMenu(WidgetTester tester) async {
  if (find.text('阅读设置').evaluate().isNotEmpty) return;
  final context = tester.element(find.byType(ReaderScreen));
  if (isDesktopAt(MediaQuery.sizeOf(context).width)) {
    await tester.tapAt(const Offset(200, 200), buttons: kSecondaryMouseButton);
  } else {
    if (find.byTooltip('菜单').evaluate().isEmpty) {
      await tester.tapAt(const Offset(160, 260));
      await tester.pump(const Duration(milliseconds: 80));
      await tester.tapAt(const Offset(160, 260));
      await tester.pumpAndSettle();
    }
    await tester.tap(find.byTooltip('菜单'));
  }
  await tester.pumpAndSettle();
}

Future<void> openReaderSettings(WidgetTester tester) async {
  await openReaderMenu(tester);
}

ReadingProgressEntry positionOf(WidgetTester tester) =>
    ProviderScope.containerOf(tester.element(find.byType(ReaderScreen)))
        .read(readingProgressQueueProvider)
        .requireValue
        .single
        .entry;

void expectPreview(WidgetTester tester) {
  final c = ProviderScope.containerOf(
    tester.element(find.byType(ReaderScreen)),
  );
  expect(c.read(readingProgressQueueProvider).requireValue, isEmpty);
}

void expectPage(WidgetTester tester, int page) =>
    expect(positionOf(tester).pageNumber, page - 1);
void expectChapter(WidgetTester tester, int chapter) =>
    expect(positionOf(tester).chapterId, chapter);

Future<void> selectReaderOption(WidgetTester tester, String option) async {
  await openReaderSettings(tester);
  await tester.pumpAndSettle();
  final choice = find.text(option);
  await tester.ensureVisible(choice);
  await tester.pumpAndSettle();
  await tester.tap(choice);
  await settleReader(tester);
  await tester.tap(find.byTooltip('关闭阅读设置'));
  await settleReader(tester);
}

Future<void> selectReadingMode(WidgetTester tester, String mode) =>
    selectReaderOption(tester, mode);

void main() {
  // 8×12 透明 PNG，与常规章节的 800×1200 元数据保持相同比例。
  final png = base64Decode(
    'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAMCAYAAABfnvydAAAA'
    'DklEQVR4nGNgGAWDBQAAAYwAAQEnIJ4AAAAASUVORK5CYII=',
  );
  final imageHttp = ImageHttpOverrides(defaultImage: png);
  setUpAll(() => HttpOverrides.global = imageHttp);

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    PaintingBinding.instance.imageCache.clear();
    PaintingBinding.instance.imageCache.clearLiveImages();
    imageHttp.requests.clear();
    imageHttp.failures.clear();
  });

  final verticalScroll = find.byWidgetPredicate(
    (widget) =>
        widget is Scrollable &&
        axisDirectionToAxis(widget.axisDirection) == Axis.vertical,
  );

  ScrollPosition firstVerticalScroll(WidgetTester tester) =>
      tester.state<ScrollableState>(verticalScroll.first).position;

  ScrollPosition readerScroll(WidgetTester tester) {
    final scroll = find.descendant(
      of: find.byType(ReaderScreen),
      matching: verticalScroll,
    );
    return tester.state<ScrollableState>(scroll).position;
  }

  // 固定 400x800 手机宽度；图片 800x1200 → 预估高度 600px。
  Future<void> pumpReader(
    WidgetTester tester, {
    int? initialPage,
    int? initialImageId,
    int initialChapter = 1,
    Future<ComicDetail> Function()? loadDetail,
    double width = 400,
    List<Chapter>? chapters,
    Future<List<ImageItem>> Function(int)? loadImages,
    Future<Comic?> Function()? onNextComic,
    ApiClient? apiClient,
    int pageCount = 10,
    double pixelRatio = 1,
    double textScale = 1,
    bool reduceMotion = false,
    MemoryProgressStorage? progressStorage,
    bool routed = false,
    bool viaDetail = false,
    ReaderPreferences preferences = const ReaderPreferences(),
  }) async {
    final client = apiClient ?? _ProgressClient();
    addTearDown(client.close);
    final images = List.generate(
      pageCount,
      (i) => ImageItem(
        id: i,
        filename: '$i.jpg',
        pageNumber: i,
        url: 'http://example.com/$i.jpg?v=1-1',
        width: 800,
        height: 1200,
      ),
    );
    final detail = ComicDetail(
      comic: Comic(id: 1, title: '测试漫画'),
      chapters: chapters ?? [const Chapter(id: 1, title: '第1话', sortOrder: 0)],
      favorited: false,
      authorFavorited: false,
      progress: null,
    );

    tester.view.physicalSize = Size(width * pixelRatio, 800 * pixelRatio);
    tester.view.devicePixelRatio = pixelRatio;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    await tester.pumpWidget(
      ProviderScope(
        retry: (_, _) => null,
        overrides: [
          readerPreferencesProvider.overrideWith(
            () => ReaderPreferencesNotifier(initial: preferences),
          ),
          apiClientProvider.overrideWithValue(client),
          progressStorageProvider.overrideWithValue(
            progressStorage ?? MemoryProgressStorage(),
          ),
          serverSessionProvider.overrideWith(
            () => ServerSessionNotifier(initialUrl: 'http://example.com'),
          ),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async =>
                loadDetail == null ? detail : await loadDetail(),
          ),
          chapterImagesProvider.overrideWith(
            (ref, id) async =>
                loadImages == null ? images : await loadImages(id),
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: TextScaler.linear(textScale),
              disableAnimations: reduceMotion,
            ),
            child: child!,
          ),
          home: routed
              ? const Scaffold(body: Text('阅读入口'))
              : ReaderScreen(
                  comicId: 1,
                  chapterId: initialChapter,
                  title: '测试漫画',
                  initialPage: initialPage,
                  initialImageId: initialImageId,
                  onNextComic: onNextComic,
                ),
        ),
      ),
    );
    if (viaDetail) {
      unawaited(
        tester
            .state<NavigatorState>(find.byType(Navigator))
            .push<void>(
              MaterialPageRoute(
                builder: (_) => const Scaffold(body: Text('详情入口')),
              ),
            ),
      );
      await tester.pumpAndSettle();
    }
    if (routed) {
      unawaited(
        tester
            .state<NavigatorState>(find.byType(Navigator))
            .push<void>(
              MaterialPageRoute(
                builder: (_) => ReaderScreen(
                  comicId: 1,
                  chapterId: initialChapter,
                  title: '测试漫画',
                  initialPage: initialPage,
                  initialImageId: initialImageId,
                  onNextComic: onNextComic,
                ),
              ),
            ),
      );
    }
    await settleReader(tester);
  }

  testWidgets('正常待传不显示按钮，后台同步失败才提示重试，成功后自动收起', (tester) async {
    final client = _ProgressClient()..failSync = true;
    await pumpReader(tester, apiClient: client);
    final container = ProviderScope.containerOf(
      tester.element(find.byType(ReaderScreen)),
    );
    await tester.drag(find.byType(ListView), const Offset(0, -650));
    await settleReader(tester);
    await openReaderSettings(tester);
    expect(container.read(localReadingProgressProvider(1)), isNotNull);
    expect(find.text('同步阅读进度'), findsNothing);
    expect(find.text('进度同步失败'), findsNothing);
    expect(find.text('重试'), findsNothing);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.inactive);
    await settleReader(tester);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await settleReader(tester);
    expect(find.text('进度同步失败'), findsOneWidget);
    expect(find.text('重试'), findsOneWidget);
    final page = container
        .read(localReadingProgressProvider(1))!
        .entry
        .pageNumber;

    client.failSync = false;
    await tester.ensureVisible(find.text('重试'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('重试'));
    await settleReader(tester);
    expect(client.positions.single.pageNumber, page);
    expect(container.read(localReadingProgressProvider(1)), isNull);
    expect(find.text('进度同步失败'), findsNothing);
    expect(find.text('重试'), findsNothing);
  });

  testWidgets('手机连续跨章保留尾页并支持回滚和本章页码跳转', (tester) async {
    await pumpReader(
      tester,
      pageCount: 3,
      chapters: const [
        Chapter(id: 1, title: '第1话', sortOrder: 0),
        Chapter(id: 2, title: '第2话', sortOrder: 1),
        Chapter(id: 3, title: '第3话', sortOrder: 2),
      ],
    );
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    controller.jumpTo(1000);
    await settleReader(tester);
    expectChapter(tester, 1);
    expect(controller.offset, 1000);
    controller.jumpTo(1800);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 1);
    await openReaderMenu(tester);
    await tester.enterText(
      find.byKey(const ValueKey('reader-page-input')),
      '2',
    );
    await tester.tap(find.byTooltip('跳转到页码'));
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 2);
    expect(controller.offset, closeTo(2400, 1));
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await tester.pumpAndSettle();
    controller.jumpTo(0);
    await settleReader(tester);
    expectChapter(tester, 1);
    expectPage(tester, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets('跨章后桌面与手机形态切换保持章内页码及连续位置', (tester) async {
    await pumpReader(
      tester,
      pageCount: 3,
      chapters: const [
        Chapter(id: 1, title: '第1话', sortOrder: 0),
        Chapter(id: 2, title: '第2话', sortOrder: 1),
      ],
      preferences: const ReaderPreferences(mode: ReaderMode.continuous),
    );
    var controller = tester.widget<ListView>(find.byType(ListView)).controller!;
    controller.jumpTo(1000);
    await settleReader(tester);
    controller.jumpTo(2400);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 2);
    tester.view.physicalSize = const Size(1200, 800);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 2);
    controller = tester.widget<ListView>(find.byType(ListView)).controller!;
    expect(controller.offset, closeTo(1440, 1));
    tester.view.physicalSize = const Size(400, 800);
    await settleReader(tester);
    expect(controller.offset, closeTo(2400, 1));
    tester.view.physicalSize = const Size(1200, 800);
    await settleReader(tester);
    await selectReadingMode(tester, '单页阅读');
    tester.view.physicalSize = const Size(400, 800);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 2);
    expect(
      tester.widget<ReaderPagedView>(find.byType(ReaderPagedView)).currentPage,
      1,
    );
    await selectReadingMode(tester, '连续阅读');
    controller = tester.widget<ListView>(find.byType(ListView)).controller!;
    expect(controller.offset, closeTo(2400, 1));
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('下一章失败保留当前正文和断点，重试可以衔接', (tester) async {
    var fail = true;
    await pumpReader(
      tester,
      chapters: const [
        Chapter(id: 1, title: '第1话', sortOrder: 0),
        Chapter(id: 2, title: '第2话', sortOrder: 1),
      ],
      loadImages: (id) async {
        if (id == 2 && fail) throw StateError('离线');
        return List.generate(
          3,
          (page) => ImageItem(
            id: id * 10 + page,
            filename: '$page.jpg',
            pageNumber: page,
            url: 'http://example.com/$id/$page.jpg',
            width: 800,
            height: 1200,
          ),
        );
      },
    );
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    controller.jumpTo(1000);
    await settleReader(tester);
    expectChapter(tester, 1);
    controller.jumpTo(controller.position.maxScrollExtent);
    await settleReader(tester);
    expect(find.text('下一章加载失败，点击重试'), findsOneWidget);
    fail = false;
    await tester.ensureVisible(find.text('下一章加载失败，点击重试'));
    await tester.tap(find.text('下一章加载失败，点击重试'));
    await tester.pump(const Duration(milliseconds: 350));
    await settleReader(tester);
    controller.jumpTo(1800);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 1);
  });

  if (const bool.fromEnvironment('COMIC_BENCHMARK')) {
    testWidgets('基线：长章节滚动', (tester) async {
      for (var pass = 0; pass < 4; pass++) {
        await tester.pumpWidget(const SizedBox.shrink());
        final watch = Stopwatch()..start();
        await pumpReader(tester, initialPage: 950, pageCount: 1000);
        final opening = watch.elapsedMilliseconds;
        final scroll = firstVerticalScroll(tester);
        final times = <int>[];
        var peak = ProcessInfo.currentRss;
        for (var step = 1; step <= 20; step++) {
          final start = watch.elapsedMicroseconds;
          scroll.jumpTo((950 + step) * 600.0);
          await settleReader(tester);
          times.add(watch.elapsedMicroseconds - start);
          if (ProcessInfo.currentRss > peak) peak = ProcessInfo.currentRss;
        }
        expectPage(tester, 971);
        await tester.pumpWidget(const SizedBox.shrink());
        times.sort();
        debugPrint(
          'BENCH reader $pass $opening ${(times[9] + times[10]) / 2000} ${times[18] / 1000} $peak ${ProcessInfo.currentRss}',
        );
      }
    });
  }

  test('不同版本共存时，旧分章记录不能借用较新下载的版本', () {
    const d = Download(
      revision: 7,
      key: '',
      comicId: 1,
      chapterId: 3,
      title: '书',
      name: '章',
      images: [],
      bytes: 0,
    );
    expect(offlineStart(d, null, null).revision, 7);
    expect(offlineStart(d, null, {'page': 2, 'image': 15}).revision, isNull);
    expect(offlineStart(d, null, {'page': 2, 'image': 15, 'baseline': 1}), (
      revision: 1,
      page: 2,
      image: 15,
    ));
  });

  testWidgets('下载后重建存储，离线读图再联网处理冲突，清理下载保留断点', (tester) async {
    final dir = (await tester.runAsync(
      () => Directory.systemTemp.createTemp('comic-offline-'),
    ))!;
    addTearDown(() => dir.delete(recursive: true));
    const server = 'http://example.com';
    const chapter = Download(
      revision: 1,
      key: 'sample',
      comicId: 1,
      chapterId: 2,
      title: '书',
      name: '章节',
      images: [
        ImageItem(
          id: 9,
          filename: '1.png',
          pageNumber: 0,
          url: '$server/static/1.png?v=1',
          width: 8,
          height: 12,
        ),
      ],
      bytes: 1,
    );
    final item = (await tester.runAsync(() async {
      final store = DiskDownloads(
        root: () async => dir,
        createClient: () => MockClient(
          (_) async => http.Response.bytes(
            png,
            200,
            headers: {'content-type': 'image/png'},
          ),
        ),
      );
      await store.save(
        server,
        chapter,
        () => false,
        (_) {},
        () async => chapter.images,
      );
      return (await DiskDownloads(root: () async => dir).list(server)).single;
    }))!;
    final storage = MemoryProgressStorage();
    var online = false;
    var writes = 0;
    final client = ApiClient(
      baseUrl: server,
      generation: 0,
      client: MockClient((req) async {
        if (!online) throw http.ClientException('离线');
        if (req.method == 'GET') {
          return http.Response(
            '{"code":0,"data":{"comicId":1,"revision":2,"position":{"chapterId":2,"pageNumber":6,"imageId":15}}}',
            200,
          );
        }
        writes++;
        return http.Response(
          '{"code":0,"data":{"comicId":1,"revision":3,"chapterId":2,"pageNumber":0,"imageId":9}}',
          200,
        );
      }),
    );
    addTearDown(client.close);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(client),
          progressStorageProvider.overrideWithValue(storage),
          serverSessionProvider.overrideWith(
            () => ServerSessionNotifier(initialUrl: server),
          ),
          comicDetailProvider.overrideWithBuild(
            (_, _) async => throw StateError('离线不能请求详情'),
          ),
          chapterImagesProvider.overrideWith(
            (_, _) async => throw StateError('离线不能请求章节'),
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: ReaderScreen(
            comicId: 1,
            chapterId: 2,
            title: '书',
            offline: item,
            initialRevision: item.revision,
          ),
        ),
      ),
    );
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 150));
    }
    expect(positionOf(tester).imageId, 9);
    expect(imageHttp.requests, isEmpty);
    expect(
      tester
          .widgetList<Image>(find.byType(Image))
          .any((w) => w.image is FileImage),
      isTrue,
    );
    final c = ProviderScope.containerOf(
      tester.element(find.byType(ReaderScreen)),
    );
    final queue = c.read(readingProgressQueueProvider.notifier);
    await queue.sync(client);
    final pending = c.read(localReadingProgressProvider(1))!;
    expect(pending.baseline, 1);
    online = true;
    await queue.sync(client);
    expect(writes, 0);
    await tester.runAsync(() async {
      final store = DiskDownloads(root: () async => dir);
      await store.remove(server, item.key);
      expect(await store.list(server), isEmpty);
    });
    expect(c.read(localReadingProgressProvider(1)), pending);
    await queue.resolve(client, pending, 2, local: true);
    expect(writes, 1);
    expect(c.read(localReadingProgressProvider(1)), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets('异版本离线打开不能在未操作时把原待传图改为另一张', (t) async {
    const origin = 'http://example.com';
    final storage = MemoryProgressStorage();
    final c = ProviderContainer(
      overrides: [
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: origin),
        ),
        apiClientProvider.overrideWithValue(_ProgressClient()),
        progressStorageProvider.overrideWithValue(storage),
      ],
    );
    addTearDown(c.dispose);
    final q = c.read(readingProgressQueueProvider.notifier);
    await q.record(
      const ReadingProgressEntry(
        comic: Comic(id: 1, title: 'book', serverUrl: origin),
        chapterId: 2,
        chapterTitle: 'c',
        pageNumber: 0,
        imageId: 95,
        baseRevision: 7,
      ),
    );
    final before = c.read(localReadingProgressProvider(1))!;
    const download = Download(
      key: 'old',
      comicId: 1,
      chapterId: 2,
      title: 'book',
      name: 'c',
      images: [
        ImageItem(
          id: 15,
          filename: 'a',
          pageNumber: 0,
          url: 'unused.img',
          width: 8,
          height: 12,
        ),
      ],
      bytes: 1,
      revision: 2,
    );
    await t.pumpWidget(
      UncontrolledProviderScope(
        container: c,
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: ReaderScreen(
            comicId: 1,
            chapterId: 2,
            title: 'book',
            offline: download,
            initialRevision: before.baseline,
            initialImageId: before.entry.imageId,
            initialPage: 0,
          ),
        ),
      ),
    );
    for (int i = 0; i < 5; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    await q.checkpointAndFlush();
    final after = c.read(localReadingProgressProvider(1))!;
    await t.pumpWidget(const SizedBox.shrink());
    expect(after.entry.imageId, 95);
  });
  testWidgets('新增长图尚在顶部不能标记已查看', (t) async {
    SharedPreferences.setMockInitialValues({
      'comic.personal.v1:http://example.com': '{"book:1":{"seen":1}}',
    });
    await pumpReader(
      t,
      width: 700,
      pageCount: 1,
      initialChapter: 2,
      chapters: const [
        Chapter(id: 1, title: '旧话', sortOrder: 0),
        Chapter(id: 2, title: '新话', sortOrder: 1),
      ],
    );
    final c = ProviderScope.containerOf(t.element(find.byType(ReaderScreen)));
    final seen = c
        .read(personalProvider('http://example.com'))
        .requireValue
        .book(1)['seen'];
    expect(firstVerticalScroll(t).pixels, 0);
    expect(firstVerticalScroll(t).maxScrollExtent, greaterThan(200));
    expect(seen, 1);
    firstVerticalScroll(t).jumpTo(firstVerticalScroll(t).maxScrollExtent);
    await t.pump(const Duration(milliseconds: 600));
    await settleReader(t);
    expect(
      c
          .read(personalProvider('http://example.com'))
          .requireValue
          .book(1)['seen'],
      2,
    );
  });

  testWidgets('在桌面跨过720宽度保留图内比例', (t) async {
    await pumpReader(
      t,
      width: 400,
      preferences: const ReaderPreferences(mode: ReaderMode.continuous),
    );
    firstVerticalScroll(t).jumpTo(1500);
    await settleReader(t);

    t.view.physicalSize = const Size(800, 800);
    await settleReader(t);

    expect(firstVerticalScroll(t).pixels, closeTo(3000, 1));
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('章节目录加载失败不应显示全书已读', (t) async {
    await pumpReader(
      t,
      loadDetail: () async => throw StateError('目录断网'),
      pageCount: 1,
    );
    expect(find.text('标记本书已读'), findsNothing);
    expect(find.text('重试加载目录'), findsOneWidget);
  });

  for (final label in ['标记本书已读', '返回书库']) {
    testWidgets('手机读完后点「$label」下缘不会触发下一个按钮', (t) async {
      var switches = 0;
      await pumpReader(
        t,
        routed: true,
        viaDetail: true,
        pageCount: 1,
        onNextComic: () async {
          switches++;
          return null;
        },
      );
      final c = ProviderScope.containerOf(t.element(find.byType(ReaderScreen)));
      await t.ensureVisible(find.text('下一本'));
      await settleReader(t);
      final button = find.widgetWithText(TextButton, label);
      final rect = t.getRect(button);
      expect(rect.height, 32);
      await t.tapAt(rect.bottomCenter - const Offset(0, 4));
      await settleReader(t);
      expect(switches, 0);
      if (label == '标记本书已读') {
        expect(find.byType(ReaderScreen), findsOneWidget);
        expect(
          c.read(personalProvider('http://example.com')).requireValue.status(1),
          ReadingState.done,
        );
      } else {
        expect(find.text('阅读入口'), findsOneWidget);
        expect(c.read(libraryNavigationProvider), 1);
      }
    }, variant: TargetPlatformVariant.only(TargetPlatform.android));
  }

  testWidgets('读完返回书库越过详情并通知首页', (t) async {
    await pumpReader(t, routed: true, viaDetail: true, pageCount: 1);
    final c = ProviderScope.containerOf(t.element(find.byType(ReaderScreen)));
    await t.ensureVisible(find.text('返回书库'));
    await t.tap(find.text('返回书库'));
    await settleReader(t);
    await t.pumpAndSettle();
    expect(find.text('阅读入口'), findsOneWidget);
    expect(c.read(libraryNavigationProvider), 1);
  });
  testWidgets('桌面分页适宽长图滚到底才清除提醒', (t) async {
    SharedPreferences.setMockInitialValues({
      'comic.personal.v1:http://example.com': '{"book:1":{"seen":0}}',
    });
    await pumpReader(
      t,
      width: 1200,
      pageCount: 1,
      preferences: const ReaderPreferences(fit: ReaderFit.fitWidth),
    );
    final c = ProviderScope.containerOf(t.element(find.byType(ReaderScreen)));
    int seen() => c
        .read(personalProvider('http://example.com'))
        .requireValue
        .book(1)['seen'];
    expect(seen(), 0);
    expect(firstVerticalScroll(t).maxScrollExtent, greaterThan(0));
    firstVerticalScroll(t).jumpTo(firstVerticalScroll(t).maxScrollExtent);
    await settleReader(t);
    expect(seen(), 1);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('旧的单本偏好保留在本机，换书始终使用全局设置', (t) async {
    SharedPreferences.setMockInitialValues({
      'comic.personal.v1:http://example.com': '{"book:1":{"prefs":{"mode":"continuous"}},"book:2":{"prefs":{"mode":"single","fit":"fitWidth"}}}',
    });
    var book = 1;
    await pumpReader(
      t,
      width: 1200,
      onNextComic: () async => Comic(id: ++book, title: '书$book'),
      loadDetail: () async => ComicDetail(
        comic: Comic(id: book, title: '书$book'),
        chapters: [Chapter(id: book, title: '章节', sortOrder: 0)],
        favorited: false,
        authorFavorited: false,
      ),
    );
    final c = ProviderScope.containerOf(t.element(find.byType(ReaderScreen)));
    expect(find.byType(ReaderPagedView), findsOneWidget);
    await c
        .read(readerPreferencesProvider.notifier)
        .update((p) => p.copyWith(mode: ReaderMode.doublePage));
    await settleReader(t);
    await openReaderMenu(t);
    await t.tap(find.text('下一本'));
    await settleReader(t);
    expect(
      t.widget<ReaderPagedView>(find.byType(ReaderPagedView)).spreadCount,
      2,
    );
    expect(
      t.widget<ReaderPageImage>(find.byType(ReaderPageImage).first).fit,
      BoxFit.contain,
    );
    final library = c.read(personalProvider('http://example.com')).requireValue;
    expect(library.book(1)['prefs']['mode'], 'continuous');
    expect(library.book(2)['prefs']['mode'], 'single');
    expect(
      (await c.read(personalProvider('http://another.test').future)).book(1),
      isEmpty,
    );
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面预览后退出不创建进度', (t) async {
    final client = _ProgressClient();
    await pumpReader(t, apiClient: client, width: 1200, routed: true);
    await t.sendKeyEvent(LogicalKeyboardKey.escape);
    await settleReader(t);
    expect(find.byType(ReaderScreen), findsNothing);
    expect(client.positions, isEmpty);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  // Android 走首页待传和详情远端，Windows 交换来源，覆盖入口、来源和平台的两两组合。
  for (final home in [true, false]) {
    for (final pending in [true, false]) {
      testWidgets(
        '${home ? "首页" : "详情"}从${pending ? "待传" : "远端"}续读补页后仍打开004.jpg',
        (t) async {
          const book = Comic(
            id: 1,
            title: '样本',
            serverUrl: 'http://example.com',
          );
          const position = ReadingProgressEntry(
            comic: book,
            chapterId: 10,
            chapterTitle: '章',
            pageNumber: 2,
            imageId: 4,
            baseRevision: 1,
          );
          final client = _ProgressClient();
          addTearDown(client.close);
          final container = ProviderContainer(
            overrides: [
              serverSessionProvider.overrideWith(
                () => ServerSessionNotifier(initialUrl: book.serverUrl),
              ),
              apiClientProvider.overrideWithValue(client),
              progressStorageProvider.overrideWithValue(
                MemoryProgressStorage(),
              ),
              randomLibraryProvider.overrideWithBuild(
                (ref, notifier) async => const RandomLibraryState(
                  seed: 1,
                  pageOffset: 1,
                  total: 1,
                  pageSize: 30,
                  comics: [book],
                ),
              ),
              recentReadingProvider.overrideWith(
                (ref) async => pending ? [] : [position],
              ),
              comicDetailProvider.overrideWithBuild(
                (ref, notifier) async => ComicDetail(
                  comic: book,
                  chapters: const [Chapter(id: 10, title: '章', sortOrder: 0)],
                  favorited: false,
                  authorFavorited: false,
                  progress: pending
                      ? null
                      : (chapterId: 10, pageNumber: 2, imageId: 4, revision: 1),
                ),
              ),
              chapterImagesProvider.overrideWith(
                (ref, id) async => [
                  for (var i = 1; i <= 5; i++)
                    ImageItem(
                      id: i,
                      filename: '00$i.jpg',
                      pageNumber: i - 1,
                      url: 'http://example.com/00$i.jpg',
                      width: 800,
                      height: 1200,
                    ),
                ],
              ),
            ],
          );
          addTearDown(container.dispose);
          if (pending) {
            await container
                .read(readingProgressQueueProvider.notifier)
                .record(position);
          }
          await t.pumpWidget(
            UncontrolledProviderScope(
              container: container,
              child: MaterialApp(
                theme: buildAppTheme(Brightness.light),
                home: home
                    ? const HomeScreen()
                    : const DetailScreen(comicId: 1),
              ),
            ),
          );
          await t.pumpAndSettle();
          await t.ensureVisible(find.text('继续阅读'));
          await t.tap(find.text('继续阅读'));
          await settleReader(t);
          final reader = t.widget<ReaderScreen>(find.byType(ReaderScreen));
          expect(reader.comicId, 1);
          expect(reader.chapterId, 10);
          expect(reader.initialPage, 2);
          expect(reader.initialImageId, 4);
          expect(reader.initialRevision, 1);
          expect(positionOf(t).pageNumber, 3);
          expect(positionOf(t).imageId, 4);
          expect(
            imageHttp.requests.containsKey('http://example.com/004.jpg'),
            isTrue,
          );
          await t.pumpWidget(const SizedBox());
        },
        variant: TargetPlatformVariant.only(
          home == pending ? TargetPlatform.android : TargetPlatform.windows,
        ),
      );
    }
  }

  testWidgets('目录恢复后当前图片仍归属于原章节', (tester) async {
    var ready = false;
    await pumpReader(
      tester,
      initialChapter: 2,
      loadDetail: () async {
        if (!ready) throw StateError('离线');
        return const ComicDetail(
          comic: Comic(id: 1, title: '测试漫画'),
          chapters: [
            Chapter(id: 1, title: '第一话', sortOrder: 0),
            Chapter(id: 2, title: '第二话', sortOrder: 1),
            Chapter(id: 3, title: '第三话', sortOrder: 2),
          ],
          favorited: false,
          authorFavorited: false,
        );
      },
    );
    ready = true;
    await openReaderMenu(tester);
    await tester.tap(find.text('章节目录'));
    await settleReader(tester);
    expect(find.text('共 3 章'), findsOneWidget);
    await tester.tap(find.byTooltip('关闭目录'));
    await tester.pumpAndSettle();
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    controller.jumpTo(600);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 2);
  });

  for (final width in [320.0, 1200.0]) {
    testWidgets('阅读面板外侧与关闭按钮只收起面板（$width）', (tester) async {
      await pumpReader(tester, width: width, initialPage: 2);
      await openReaderSettings(tester);
      expect(find.text('阅读背景'), findsOneWidget);
      for (final label in ['单独保存本书设置', '添加本机书签', '下载当前章节', '图片信息', '自动滚动／翻页']) {
        expect(find.text(label), findsNothing);
      }
      final tab = tester.getRect(find.text('章节目录'));
      await tester.tap(find.text('章节目录'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('关闭目录'), findsOneWidget);
      expect(tester.getRect(find.text('章节目录')), tab);
      expect(find.byType(ReaderProgressBar), findsOneWidget);
      expect(find.text('阅读模式'), findsNothing);
      await tester.tap(find.text('阅读设置'));
      await tester.pumpAndSettle();
      expect(tester.getRect(find.text('章节目录')), tab);
      expect(find.byType(ReaderProgressBar), findsOneWidget);
      expect(find.byTooltip('关闭阅读设置'), findsOneWidget);
      await tester.tapAt(const Offset(12, 12));
      await tester.pumpAndSettle();
      expect(find.byTooltip('关闭阅读设置'), findsNothing);
      expect(find.byType(ReaderScreen), findsOneWidget);
      expectPage(tester, 3);
      await openReaderSettings(tester);
      await tester.tap(find.byTooltip('关闭阅读设置'));
      await tester.pumpAndSettle();
      expect(find.byTooltip('关闭阅读设置'), findsNothing);
      expectPage(tester, 3);
      expect(tester.takeException(), isNull);
    }, variant: const TargetPlatformVariant({TargetPlatform.windows}));
  }

  for (final mobile in [true, false]) {
    testWidgets(
      '阅读面板沿贴边方向进出，退场期间连续返回不穿透',
      (tester) async {
        await pumpReader(tester, width: mobile ? 390 : 1100, initialPage: 2);
        if (mobile) {
          await tester.tapAt(const Offset(160, 260));
          await tester.pump(const Duration(milliseconds: 80));
          await tester.tapAt(const Offset(160, 260));
          await tester.pumpAndSettle();
          await tester.tap(find.byTooltip('菜单'));
        } else {
          await tester.tapAt(
            const Offset(200, 200),
            buttons: kSecondaryMouseButton,
          );
        }
        final panel = find.byType(SidePanel);
        double position() {
          final origin = tester.getTopLeft(panel);
          return mobile ? origin.dy : origin.dx;
        }

        await tester.pump();
        await tester.pump(const Duration(milliseconds: 80));
        final entering = position();
        await tester.pumpAndSettle();
        final resting = position();
        expect(entering, greaterThan(resting));
        await tester.tap(find.text('章节目录'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 60));
        final chapter = find.text('共 1 章');
        final from = tester.getTopLeft(chapter).dx;
        expect(position(), resting);
        await tester.pumpAndSettle();
        expect(from, greaterThan(tester.getTopLeft(chapter).dx));
        await tester.tap(find.byTooltip('关闭目录'));
        await tester.pump();
        await tester.pump(const Duration(milliseconds: 90));
        expect(position(), greaterThan(resting));
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(panel, findsNothing);
        expect(find.byType(ReaderScreen), findsOneWidget);
        expectPage(tester, 3);
      },
      variant: TargetPlatformVariant.only(
        mobile ? TargetPlatform.android : TargetPlatform.windows,
      ),
    );
  }

  testWidgets('减少动画时阅读面板立即定位和关闭', (tester) async {
    await pumpReader(tester, width: 1100, reduceMotion: true);
    await tester.tapAt(const Offset(200, 200), buttons: kSecondaryMouseButton);
    await tester.pump();
    expect(
      tester.getTopLeft(find.byType(SidePanel)).dx,
      1100 - SidePanel.width,
    );
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await tester.pump();
    expect(find.byType(SidePanel), findsNothing);
    await tester.pumpAndSettle();
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('手机系统返回先关闭设置，全部分组展开且关闭入口固定', (tester) async {
    await pumpReader(tester, width: 320, textScale: 2);
    await openReaderSettings(tester);
    expect(find.byTooltip('关闭阅读设置').hitTestable(), findsOneWidget);
    await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();
    expect(find.byType(ReaderScreen), findsOneWidget);
    expect(find.byTooltip('关闭阅读设置'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('桌面目录单行紧凑显示，长章名不挤占张数，当前章标记不影响对齐', (tester) async {
    const longName = '第2话 · 这是一段超过一行的长章节名称，后面仍然应当保留张数';
    await pumpReader(
      tester,
      width: 1200,
      chapters: const [
        Chapter(id: 1, title: '第1话', sortOrder: 0, imageCount: 68),
        Chapter(id: 2, title: longName, sortOrder: 1, imageCount: 102),
      ],
    );
    await openReaderMenu(tester);
    expect(find.byTooltip('用于单页与双页；连续阅读可在阅读面板调整缩放'), findsNothing);
    await tester.tap(find.text('章节目录'));
    await tester.pumpAndSettle();
    final rows = find.byType(ListTile);
    expect(tester.getSize(rows.first).height, 40);
    expect(tester.getSize(rows.last).height, 40);
    expect(
      tester.getCenter(find.text('68 张')).dy,
      closeTo(tester.getCenter(rows.first).dy, 1),
    );
    expect(
      tester.getCenter(find.text(longName)).dy,
      closeTo(tester.getCenter(find.text('102 张')).dy, 1),
    );
    expect(
      tester.getTopRight(find.text('68 张')).dx,
      closeTo(tester.getTopRight(find.text('102 张')).dx, 1),
    );
    expect(materialTooltip(longName), findsNothing);
    expect(materialTooltip('第1话'), findsNothing);
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('手机目录可滚动换章并关闭面板', (tester) async {
    final chapters = List.generate(
      40,
      (i) => Chapter(id: i + 1, title: '第${i + 1}话', sortOrder: i),
    );
    await pumpReader(tester, width: 320, chapters: chapters);
    await openReaderMenu(tester);
    await tester.tap(find.text('章节目录'));
    await tester.pumpAndSettle();
    expect(find.text('共 40 章'), findsOneWidget);
    expect(find.byIcon(Icons.check), findsOneWidget);
    await tester.scrollUntilVisible(
      find.text('第40话'),
      400,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.tap(find.text('第40话'));
    await settleReader(tester);
    expectChapter(tester, 40);
    expect(find.text('共 40 章'), findsNothing);
    await openReaderMenu(tester);
    await tester.tap(find.text('章节目录'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('关闭目录'));
    await tester.pumpAndSettle();
    expect(find.text('共 40 章'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('手机阅读面板单行按钮、跳页和分段高 32，独立关闭按钮触控高 48', (tester) async {
    await pumpReader(
      tester,
      width: 390,
      preferences: const ReaderPreferences(mode: ReaderMode.single),
    );
    await openReaderSettings(tester);
    await tester.pumpAndSettle();
    expect(tester.getSize(find.byType(ChoiceStrip<ReaderMode>)).height, 32);
    expect(
      tester.getSize(find.byType(ChoiceStrip<ReaderBackground>)).height,
      32,
    );
    expect(
      tester.getSize(find.byKey(const ValueKey('reader-page-input'))).height,
      32,
    );
    final exit = find.ancestor(
      of: find.text('退出阅读'),
      matching: find.byWidgetPredicate((w) => w is OutlinedButton),
    );
    expect(tester.getSize(exit).height, 32);
    expect(tester.getSize(iconButtonWithTooltip('跳转到页码')), const Size(48, 32));
    expect(tester.getSize(find.byType(SidePanel)).height, 632);
    expect(find.byTooltip('菜单'), findsNothing);
    expect(find.byTooltip('下一页'), findsNothing);
    expect(find.text('测试漫画'), findsOneWidget);
    final marker = find.byKey(const ValueKey('section-tab-indicator'));
    final before = tester.getCenter(marker);
    expect(tester.getSize(marker), const Size(24, 3));
    await tester.drag(find.text('阅读设置'), const Offset(180, 0));
    await tester.pumpAndSettle();
    expect(tester.getCenter(marker).dx, greaterThan(before.dx));
    await tester.tap(find.text('阅读设置'));
    await tester.pumpAndSettle();
    expect(tester.getCenter(marker), before);
    final close = tester.getRect(iconButtonWithTooltip('关闭阅读设置'));
    expect(close.height, 48);
    await tester.tapAt(close.topCenter + const Offset(0, 2));
    await tester.pumpAndSettle();
    expect(find.byTooltip('关闭阅读设置'), findsNothing);
    expect(find.byTooltip('菜单'), findsOneWidget);
    expect(find.byTooltip('下一页'), findsOneWidget);
    expect(find.text('测试漫画'), findsOneWidget);
    expect(find.text('第1话'), findsOneWidget);
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('手机横屏可滚动阅读设置，退出操作始终可见', (tester) async {
    await pumpReader(tester, width: 820);
    tester.view.physicalSize = const Size(820, 390);
    await tester.pumpAndSettle();
    await openReaderSettings(tester);
    expect(tester.getSize(find.byType(SidePanel)), const Size(640, 390 * .88));
    expect(tester.getSize(iconButtonWithTooltip('放大')), const Size(48, 32));
    final bottom = tester.getRect(find.text('退出阅读'));
    await tester.drag(find.text('阅读模式'), const Offset(0, -300));
    await tester.pumpAndSettle();
    expect(find.text('阅读背景').hitTestable(), findsOneWidget);
    expect(tester.getRect(find.text('退出阅读')), bottom);
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('手机阅读背景与设置页双向同步且大字体可用', (tester) async {
    await pumpReader(tester, width: 320, textScale: 2);
    expect(tester.takeException(), isNull);
    expect(find.byType(PopupMenuButton<ReaderMode>), findsNothing);
    expect(find.byType(PopupMenuButton<String>), findsNothing);
    await selectReaderOption(tester, '护眼米色');
    expect(find.byType(ListView), findsOneWidget);
    await tester.drag(find.byType(ListView), const Offset(0, -500));
    await settleReader(tester);
    final container = ProviderScope.containerOf(
      tester.element(find.byType(ReaderScreen)),
    );
    expect((await loadReaderPreferences()).background, ReaderBackground.paper);
    final navigator = Navigator.of(tester.element(find.byType(ReaderScreen)));
    unawaited(
      navigator.push(
        MaterialPageRoute<void>(builder: (_) => const SettingsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.byType(ChoiceStrip<ReaderBackground>), findsNothing);
    final current = find.text('护眼米色');
    await tester.ensureVisible(current);
    await tester.tap(current);
    await tester.pumpAndSettle();
    expect(
      tester.widget<ListTile>(find.widgetWithText(ListTile, '护眼米色')).selected,
      isTrue,
    );
    final gray = find.text('灰色');
    await tester.ensureVisible(gray);
    await tester.pumpAndSettle();
    await tester.tap(gray);
    await tester.pumpAndSettle();
    expect(
      container.read(readerPreferencesProvider).background,
      ReaderBackground.gray,
    );
    navigator.pop();
    await settleReader(tester);
    final scaffold = tester.widget<Scaffold>(
      find
          .descendant(
            of: find.byType(ReaderScreen),
            matching: find.byType(Scaffold),
          )
          .first,
    );
    expect(scaffold.backgroundColor, const Color(0xff35383d));
    await openReaderSettings(tester);
    await tester.pumpAndSettle();
    final grayInReader = find.text('灰色');
    await tester.ensureVisible(grayInReader);
    await tester.pumpAndSettle();
    expect(
      tester
          .widget<ChoiceStrip<ReaderBackground>>(
            find.byType(ChoiceStrip<ReaderBackground>),
          )
          .value,
      ReaderBackground.gray,
    );
    expect(find.byTooltip('关闭阅读设置').hitTestable(), findsOneWidget);
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await settleReader(tester);
    expectPage(tester, 2);
    expect(tester.takeException(), isNull);
  });

  testWidgets('双页 RTL 排序、奇数尾页和窄屏切换保留全局偏好与断点', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      pageCount: 5,
      preferences: const ReaderPreferences(
        mode: ReaderMode.doublePage,
        direction: ReadingDirection.rightToLeft,
        autoHide: false,
      ),
    );
    final first = find.byKey(const ValueKey('page-img-0-0'));
    final second = find.byKey(const ValueKey('page-img-1-0'));
    expect(tester.getTopLeft(second).dx, lessThan(tester.getTopLeft(first).dx));
    expect(tester.getSize(first).width, 600);
    expect(
      (tester.widget<Image>(first).image as DisplaySizedNetworkImage).width,
      768,
    );
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await settleReader(tester);
    expectPage(tester, 3);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowLeft);
    await settleReader(tester);
    final last = find.byKey(const ValueKey('page-img-4-0'));
    expect(tester.getTopLeft(last).dx, 600);
    expectPage(tester, 5);
    tester.view.physicalSize = const Size(400, 800);
    await settleReader(tester);
    expect(tester.getSize(last).width, 200);
    expect(tester.getTopLeft(last).dx, 200);
    final container = ProviderScope.containerOf(
      tester.element(find.byType(ReaderScreen)),
    );
    expect(
      container.read(readerPreferencesProvider).mode,
      ReaderMode.doublePage,
    );
    expect(
      container
          .read(readingProgressQueueProvider)
          .requireValue
          .single
          .entry
          .pageNumber,
      4,
    );
    expect(tester.takeException(), isNull);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('适应宽度先滚动图内长图，到底后滚轮才翻页', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      preferences: const ReaderPreferences(
        mode: ReaderMode.single,
        fit: ReaderFit.fitWidth,
        autoHide: false,
      ),
    );
    final image = find.byKey(const ValueKey('page-img-0-0'));
    final position = tester.getCenter(find.byType(Image).first);
    await tester.sendEventToBinding(
      PointerScrollEvent(
        position: Offset(position.dx, 300),
        scrollDelta: const Offset(0, 100),
      ),
    );
    await settleReader(tester);
    expectPage(tester, 1);
    final scroll = firstVerticalScroll(tester);
    expect(scroll.pixels, greaterThan(0));
    scroll.jumpTo(scroll.maxScrollExtent);
    await tester.pump();
    await tester.sendEventToBinding(
      const PointerScrollEvent(
        position: Offset(600, 300),
        scrollDelta: Offset(0, 100),
      ),
    );
    await settleReader(tester);
    expectPage(tester, 2);
    expect(image, findsNothing);
    expect(tester.takeException(), isNull);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('手机使用保存的分页偏好，双击控制层手动关闭且正文不常驻缩放工具', (tester) async {
    await pumpReader(
      tester,
      width: 320,
      preferences: const ReaderPreferences(mode: ReaderMode.single),
    );
    expect(find.byType(ReaderPagedView), findsOneWidget);
    expect(find.byType(ReaderProgressBar), findsNothing);
    await openReaderMenu(tester);
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await tester.pumpAndSettle();
    expect(find.byType(ReaderProgressBar), findsNothing);
    await tester.pump(const Duration(seconds: 6));
    expect(find.byTooltip('关闭控制层').hitTestable(), findsOneWidget);
    await tester.tap(find.byTooltip('关闭控制层'));
    await tester.pumpAndSettle();
    expect(find.byType(ReaderProgressBar), findsNothing);
    await openReaderSettings(tester);
    expect(find.text('页面适配'), findsOneWidget);
    expect(find.text('阅读模式'), findsOneWidget);
    expect(find.text('翻页方向'), findsOneWidget);
    expect(find.byKey(const ValueKey('reader-zoom')), findsNothing);
    expect(find.byType(InteractiveViewer), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('桌面阅读模式位置固定，连续阅读以缩放替换分页选项', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      preferences: const ReaderPreferences(mode: ReaderMode.single),
    );
    await openReaderSettings(tester);
    final mode = find.text('阅读模式');
    final before = tester.getTopLeft(mode);
    expect(find.text('翻页方向'), findsOneWidget);
    await tester.tap(find.text('连续阅读'));
    await settleReader(tester);
    expect(tester.getTopLeft(mode), before);
    expect(find.text('翻页方向'), findsNothing);
    expect(find.text('页面适配'), findsNothing);
    expect(
      tester.getTopLeft(find.byKey(const ValueKey('reader-zoom'))).dy,
      greaterThan(before.dy),
    );
    await tester.tap(find.text('单页阅读'));
    await settleReader(tester);
    expect(tester.getTopLeft(mode), before);
    expect(find.text('页面适配'), findsOneWidget);
    expect(find.byKey(const ValueKey('reader-zoom')), findsNothing);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('单话面板进度在标签切换之前，底部退出与换书同行等高', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      pageCount: 115,
      chapters: const [
        Chapter(id: 1, title: '第1话', sortOrder: 0, imageCount: 115),
      ],
      onNextComic: () async => null,
    );
    await openReaderSettings(tester);
    expect(find.textContaining('全书'), findsNothing);
    expect(find.text('/ 115'), findsOneWidget);
    expect(find.byTooltip('上一章'), findsNothing);
    expect(find.byTooltip('下一章'), findsNothing);
    final title = tester.getCenter(
      find.descendant(
        of: find.byType(ReaderProgressBar),
        matching: find.text('第1话'),
      ),
    );
    expect(tester.getCenter(find.byTooltip('跳转到页码')).dy, title.dy);
    final slider = tester.getRect(
      find.descendant(
        of: find.byType(ReaderProgressBar),
        matching: find.byType(Slider),
      ),
    );
    expect(find.text('章节目录'), findsOneWidget);
    final tabs = tester.getRect(find.text('章节目录'));
    expect(tabs.top, greaterThan(slider.bottom));
    expect(tabs.bottom, lessThan(tester.getTopLeft(find.text('阅读模式')).dy));
    expect(
      tester.getCenter(find.byIcon(Icons.crop_portrait)).dy,
      lessThan(tester.getCenter(find.text('单页阅读')).dy),
    );
    expect(
      tester.getCenter(find.byIcon(Icons.fit_screen_outlined)).dy,
      closeTo(tester.getCenter(find.text('适应窗口')).dy, 1),
    );
    final buttons = [
      for (final label in ['退出阅读', '上一本', '下一本'])
        tester.getRect(
          find
              .ancestor(of: find.text(label), matching: find.byType(Material))
              .first,
        ),
    ];
    expect(buttons.first.left, slider.left);
    expect(
      buttons.first.top,
      greaterThan(tester.getBottomLeft(find.text('阅读背景')).dy),
    );
    expect(buttons.last.right, slider.right);
    for (final button in buttons) {
      expect(button.top, buttons.first.top);
      expect(button.height, 32);
      expect(button.width, closeTo(buttons.first.width, 0.01));
    }
    expect(tester.takeException(), isNull);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('多话面板保留全书进度并区分换章与换书', (tester) async {
    await pumpReader(
      tester,
      width: 390,
      chapters: const [
        Chapter(id: 1, title: '第一话', sortOrder: 0, imageCount: 10),
        Chapter(id: 2, title: '第二话', sortOrder: 1, imageCount: 16),
      ],
      onNextComic: () async => null,
    );
    await openReaderSettings(tester);
    expect(find.text('全书 1 / 26 页'), findsOneWidget);
    expect(find.text('章节目录'), findsOneWidget);
    final previous = tester.getCenter(find.byTooltip('上一章'));
    final next = tester.getCenter(find.byTooltip('下一章'));
    final slider = tester.getRect(
      find.descendant(
        of: find.byType(ReaderProgressBar),
        matching: find.byType(Slider),
      ),
    );
    expect(previous.dy, slider.center.dy);
    expect(previous.dx, lessThan(slider.left));
    expect(next.dx, greaterThan(slider.right));
    final footer = tester.getRect(find.text('上一本'));
    await tester.tap(find.text('章节目录'));
    await tester.pumpAndSettle();
    expect(tester.getRect(find.text('上一本')), footer);
    expect(find.text('全书 1 / 26 页'), findsOneWidget);
    await tester.tap(find.byTooltip('下一章'));
    await settleReader(tester);
    expectChapter(tester, 2);
    expect(tester.takeException(), isNull);
  });

  testWidgets('320px 手机默认连续阅读且只有一个全局设置入口', (tester) async {
    await pumpReader(tester, width: 320, onNextComic: () async => null);
    expect(find.byType(ListView), findsOneWidget);
    expect(find.byTooltip('阅读方式'), findsNothing);
    await openReaderMenu(tester);
    expect(find.text('阅读设置'), findsOneWidget);
    expect(find.text('跟随设备'), findsOneWidget);
    expect(find.byKey(const ValueKey('reader-zoom')), findsOneWidget);
    expect(find.text('页面适配'), findsNothing);
    expect(find.text('翻页方向'), findsNothing);
    expect(tester.takeException(), isNull);
  });

  testWidgets('手机切换单页和双页、调整方向与适配，返回连续阅读保持页码', (tester) async {
    await pumpReader(tester, width: 390, initialPage: 1);
    await selectReadingMode(tester, '单页阅读');
    ReaderPagedView view() =>
        tester.widget<ReaderPagedView>(find.byType(ReaderPagedView));
    expect(view().spreadCount, 1);
    expect(view().currentPage, 1);
    await tester.fling(
      find.byType(ReaderPagedView),
      const Offset(-180, 0),
      1000,
    );
    await settleReader(tester);
    expectPage(tester, 3);
    await selectReadingMode(tester, '双页阅读');
    await selectReaderOption(tester, '从右到左');
    await selectReaderOption(tester, '适应宽度');
    expect(view().rightToLeft, isTrue);
    expect(view().spreadCount, 2);
    final first = tester.widget<ReaderPageImage>(
      find.byType(ReaderPageImage).first,
    );
    expect(first.page, 3);
    expect(first.slot.width, 195);
    expect(first.fit, BoxFit.fitWidth);
    await tester.drag(find.byType(ReaderPagedView), const Offset(150, 0));
    await settleReader(tester);
    expectPage(tester, 5);
    await selectReaderOption(tester, '实际大小');
    expect(
      tester.widget<ReaderPageImage>(find.byType(ReaderPageImage).first).fit,
      BoxFit.none,
    );
    final saved = await loadReaderPreferences();
    expect(saved.mode, ReaderMode.doublePage);
    expect(saved.direction, ReadingDirection.rightToLeft);
    expect(saved.fit, ReaderFit.original);
    await selectReadingMode(tester, '跟随设备');
    expect(find.byType(ReaderPagedView), findsNothing);
    expect(
      tester.widget<ListView>(find.byType(ListView)).controller!.offset,
      closeTo(2340, 1),
    );
    expectPage(tester, 5);
    expect(tester.takeException(), isNull);
  });

  testWidgets('iOS 分页左缘右滑只返回，不能同时翻页', (tester) async {
    final client = _ProgressClient();
    await pumpReader(
      tester,
      routed: true,
      apiClient: client,
      preferences: const ReaderPreferences(
        mode: ReaderMode.single,
        direction: ReadingDirection.rightToLeft,
      ),
    );
    await tester.flingFrom(const Offset(8, 300), const Offset(170, 0), 1000);
    await tester.pumpAndSettle();
    expect(find.text('阅读入口'), findsOneWidget);
    expect(client.positions, isEmpty);
  }, variant: TargetPlatformVariant.only(TargetPlatform.iOS));

  testWidgets('连续缩放保留页内位置，恢复默认后仍能纵向滚动', (tester) async {
    await pumpReader(tester);
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    controller.jumpTo(1350); // 第三页的四分之一。
    await settleReader(tester);
    expectPage(tester, 3);
    await openReaderSettings(tester);
    tester.widget<Slider>(find.byKey(const ValueKey('reader-zoom'))).onChanged!(
      2,
    );
    await settleReader(tester);
    expect(controller.offset, closeTo(2700, 1));
    expect(tester.getSize(find.byType(ListView)).width, 800);
    expectPage(tester, 3);
    expect(find.text('200%'), findsOneWidget);
    await tester.tap(find.byTooltip('缩小'));
    await settleReader(tester);
    expect(find.text('190%'), findsOneWidget);
    await tester.tap(find.byTooltip('放大'));
    await settleReader(tester);
    expect(find.text('200%'), findsOneWidget);
    await tester.tap(find.byTooltip('恢复默认大小'));
    await settleReader(tester);
    expect(find.text('100%'), findsOneWidget);
    expect(controller.offset, closeTo(1350, 1));
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await settleReader(tester);
    await tester.drag(find.byType(ListView), const Offset(0, -300));
    await settleReader(tester);
    expect(controller.offset, greaterThan(1350));
  });

  testWidgets('双指缩放后可横向查看，松手后恢复纵向阅读', (tester) async {
    await pumpReader(tester);
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    controller.jumpTo(1350);
    await settleReader(tester);
    final first = await tester.startGesture(const Offset(120, 400), pointer: 1);
    final second = await tester.startGesture(
      const Offset(280, 400),
      pointer: 2,
    );
    await tester.pump();
    await first.moveTo(const Offset(40, 400));
    await second.moveTo(const Offset(360, 400));
    await tester.pump();
    await first.up();
    await second.up();
    await settleReader(tester);
    expect(tester.getSize(find.byType(ListView)).width, closeTo(800, 1));
    expect(controller.offset, closeTo(2700, 1));
    expectPage(tester, 3);
    final horizontal = tester.widget<SingleChildScrollView>(
      find.byWidgetPredicate(
        (widget) =>
            widget is SingleChildScrollView &&
            widget.scrollDirection == Axis.horizontal,
      ),
    );
    final horizontalOffset = horizontal.controller!.offset;
    await tester.dragFrom(const Offset(200, 400), const Offset(-150, 0));
    await settleReader(tester);
    expect(horizontal.controller!.offset, greaterThan(horizontalOffset));
    expect(controller.offset, closeTo(2700, 1));
    expectPage(tester, 3);
    await tester.dragFrom(const Offset(200, 400), const Offset(0, -300));
    await settleReader(tester);
    expect(controller.offset, greaterThan(2700));
  });

  testWidgets('错误尺寸的初始跳页在解码校正后仍保持目标页', (tester) async {
    await pumpReader(
      tester,
      initialPage: 4,
      loadImages: (id) async => List.generate(
        10,
        (i) => ImageItem(
          id: i,
          filename: '$i.jpg',
          pageNumber: i,
          url: 'http://example.com/$i.jpg?v=1-1',
          width: 800,
          height: 2400,
        ),
      ),
    );
    expectPage(tester, 5);
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    final displayed = tester.widgetList<Image>(find.byType(Image)).toList();
    for (final image in displayed) {
      expect(tester.getSize(find.byWidget(image)).height, closeTo(600, 1));
    }
    await openReaderSettings(tester);
    tester.widget<ReaderProgressBar>(find.byType(ReaderProgressBar)).onSeek(4);
    await settleReader(tester);
    expectPage(tester, 5);
    expect(controller.offset, greaterThan(0));
  });

  testWidgets('放大后桌面支持鼠标横向拖动且不改变页码', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      preferences: const ReaderPreferences(mode: ReaderMode.continuous),
    );
    await openReaderSettings(tester);
    tester.widget<Slider>(find.byKey(const ValueKey('reader-zoom'))).onChanged!(
      2,
    );
    await settleReader(tester);
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await settleReader(tester);
    final horizontal = tester.widget<SingleChildScrollView>(
      find.byWidgetPredicate(
        (widget) =>
            widget is SingleChildScrollView &&
            widget.scrollDirection == Axis.horizontal,
      ),
    );
    final before = horizontal.controller!.offset;
    final pointer = await tester.startGesture(
      const Offset(600, 400),
      kind: PointerDeviceKind.mouse,
    );
    await pointer.moveBy(const Offset(-50, 0));
    await tester.pump();
    await pointer.moveBy(const Offset(-100, 0));
    await pointer.up();
    await settleReader(tester);
    expect(horizontal.controller!.offset, greaterThan(before));
    expectPreview(tester);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('未知及错误尺寸按解码比例衔接，不额外请求尺寸', (tester) async {
    final client = _DimensionProgressClient();
    await pumpReader(
      tester,
      apiClient: client,
      loadImages: (id) async => List.generate(
        10,
        (i) => ImageItem(
          id: i,
          filename: '$i.jpg',
          pageNumber: i,
          url: 'http://example.com/$i.jpg?v=1-1',
          width: i == 0 ? null : 800,
          height: i == 0 ? null : 2400,
        ),
      ),
    );
    final images = tester.widgetList<Image>(find.byType(Image)).toList();
    expect(images.length, greaterThanOrEqualTo(2));
    expect(tester.getSize(find.byWidget(images[0])).height, closeTo(600, 1));
    expect(tester.getSize(find.byWidget(images[1])).height, closeTo(600, 1));
    expect(
      tester.getTopLeft(find.byWidget(images[1])).dy,
      closeTo(tester.getBottomLeft(find.byWidget(images[0])).dy, 1),
    );
    expectPreview(tester);
    await openReaderSettings(tester);
    expect(client.dimensionRequests, 0);
    expectPreview(tester);
  });

  testWidgets('桌面 Ctrl 滚轮缩放保持页内位置且不滚动或续章', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      preferences: const ReaderPreferences(mode: ReaderMode.continuous),
    );
    final controller = tester
        .widget<ListView>(find.byType(ListView))
        .controller!;
    controller.jumpTo(1600);
    await settleReader(tester);
    await tester.sendKeyDownEvent(LogicalKeyboardKey.controlLeft);
    await tester.sendEventToBinding(
      const PointerScrollEvent(
        position: Offset(400, 400),
        scrollDelta: Offset(0, -120),
      ),
    );
    await tester.sendKeyUpEvent(LogicalKeyboardKey.controlLeft);
    await settleReader(tester);
    final width = tester.getSize(find.byType(ListView)).width;
    expect(width, greaterThan(960));
    expect(controller.offset, closeTo(1600 * width / 960, 1));
    expectPage(tester, 2);
    expectChapter(tester, 1);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面模式切换保留页码，连续滚动与键盘跳转同步本机断点', (tester) async {
    await pumpReader(tester, width: 1200, initialPage: 2);
    expect(find.byType(ListView), findsNothing);
    await selectReadingMode(tester, '连续阅读');
    final list = tester.widget<ListView>(find.byType(ListView));
    expect(tester.getSize(find.byType(ListView)).width, 960);
    expect(list.controller!.offset, closeTo(2 * 1440, 1));
    expectPage(tester, 3);
    await tester.pump(const Duration(seconds: 4));
    expect(find.byType(ReaderProgressBar), findsNothing);
    await openReaderMenu(tester);
    expect(find.byType(ReaderProgressBar), findsOneWidget);
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await settleReader(tester);
    expect(list.controller!.offset, closeTo(2 * 1440, 1));
    list.controller!.jumpTo(3 * 1440);
    await settleReader(tester);
    expectPage(tester, 4);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    expect(list.controller!.offset, closeTo(4 * 1440, 1));
    expectPage(tester, 5);
    await selectReadingMode(tester, '单页阅读');
    expect(find.byType(ListView), findsNothing);
    expectPage(tester, 5);
    await selectReadingMode(tester, '连续阅读');
    expect(
      tester.widget<ListView>(find.byType(ListView)).controller!.offset,
      closeTo(4 * 1440, 1),
    );
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('连续模式窗口缩放与末页跳转保留章节，滚动到底后才续章', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      initialPage: 2,
      chapters: [
        const Chapter(id: 1, title: '第1话', sortOrder: 0),
        const Chapter(id: 2, title: '第2话', sortOrder: 1),
      ],
    );
    await selectReadingMode(tester, '连续阅读');
    tester.view.physicalSize = const Size(800, 800);
    await settleReader(tester);
    expect(
      tester.widget<ListView>(find.byType(ListView)).controller!.offset,
      closeTo(2 * 1200, 1),
    );
    expectPage(tester, 3);
    await openReaderMenu(tester);
    tester.widget<ReaderProgressBar>(find.byType(ReaderProgressBar)).onSeek(9);
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await settleReader(tester);
    expectChapter(tester, 1);
    expectPage(tester, 10);
    tester.view.physicalSize = const Size(800, 2000);
    await settleReader(tester);
    expectChapter(tester, 1);
    expectPage(tester, 10);
    tester.view.physicalSize = const Size(800, 800);
    await settleReader(tester);
    final list = tester.widget<ListView>(find.byType(ListView));
    list.controller!.jumpTo(list.controller!.position.maxScrollExtent);
    await settleReader(tester);
    expectChapter(tester, 2);
    expectPage(tester, 1);
    expect(
      tester.widget<ListView>(find.byType(ListView)).controller!.offset,
      0,
    );
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('桌面连续阅读短章节滚轮到底可续章，模式切换本身不续章', (tester) async {
    await pumpReader(
      tester,
      width: 1200,
      pageCount: 1,
      chapters: [
        const Chapter(id: 1, title: '第1话', sortOrder: 0),
        const Chapter(id: 2, title: '第2话', sortOrder: 1),
      ],
    );
    tester.view.physicalSize = const Size(1200, 2000);
    await settleReader(tester);
    await selectReadingMode(tester, '连续阅读');
    expectPreview(tester);
    await tester.sendEventToBinding(
      PointerScrollEvent(
        position: tester.getCenter(find.byType(ListView)),
        scrollDelta: const Offset(0, 100),
      ),
    );
    await settleReader(tester);
    expectChapter(tester, 2);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('换书前本机写入失败保留当前漫画，恢复后可重试', (tester) async {
    final storage = MemoryProgressStorage();
    var calls = 0;
    await pumpReader(
      tester,
      width: 1200,
      progressStorage: storage,
      onNextComic: () async {
        calls++;
        return null;
      },
    );
    storage.failWrite = true;
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    await openReaderMenu(tester);
    await tester.tap(find.text('下一本'));
    await tester.pumpAndSettle();
    expect(calls, 0);
    expect(find.byType(ReaderScreen), findsOneWidget);
    expect(find.text('阅读进度无法保存在本机，请重试'), findsOneWidget);
    storage.failWrite = false;
    await openReaderMenu(tester);
    await tester.tap(find.text('下一本'));
    await tester.pumpAndSettle();
    expect(calls, 1);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('路由返回先关面板，保存失败不退出，恢复后只补传一次', (tester) async {
    final storage = MemoryProgressStorage();
    final client = _ProgressClient();
    await pumpReader(
      tester,
      width: 1200,
      progressStorage: storage,
      apiClient: client,
      routed: true,
    );
    final navigator = tester.state<NavigatorState>(find.byType(Navigator));
    await openReaderMenu(tester);
    await navigator.maybePop();
    await tester.pumpAndSettle();
    expect(find.text('阅读设置'), findsNothing);
    expect(find.byType(ReaderScreen), findsOneWidget);
    expect(client.positions, isEmpty);
    storage.failWrite = true;
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    await navigator.maybePop();
    await tester.pumpAndSettle();
    expect(find.byType(ReaderScreen), findsOneWidget);
    expect(client.positions, isEmpty);
    storage.failWrite = false;
    await navigator.maybePop();
    await navigator.maybePop();
    await tester.pumpAndSettle();
    expect(find.byType(ReaderScreen), findsNothing);
    expect(find.text('阅读入口'), findsOneWidget);
    expect(client.positions, [(comicId: 1, chapterId: 1, pageNumber: 1)]);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('iOS 边缘返回先关面板，保存失败保留阅读器并可重试', (tester) async {
    final storage = MemoryProgressStorage()..failWrite = true;
    final client = _ProgressClient();
    await pumpReader(
      tester,
      progressStorage: storage,
      apiClient: client,
      routed: true,
    );
    await tester.dragFrom(const Offset(100, 300), const Offset(150, 0));
    await settleReader(tester);
    expect(find.byType(ReaderScreen), findsOneWidget);
    await tester.dragFrom(const Offset(8, 400), const Offset(0, -150));
    await settleReader(tester);
    expect(find.byType(ReaderScreen), findsOneWidget);
    await openReaderMenu(tester);
    tester.widget<Slider>(find.byKey(const ValueKey('reader-zoom'))).onChanged!(
      2,
    );
    await settleReader(tester);
    await tester.dragFrom(const Offset(8, 100), const Offset(150, 0));
    await settleReader(tester);
    expect(find.text('阅读设置'), findsNothing);
    expect(find.byType(ReaderScreen), findsOneWidget);
    await tester.dragFrom(const Offset(8, 300), const Offset(150, 0));
    await settleReader(tester);
    expect(find.byType(ReaderScreen), findsOneWidget);
    expect(client.positions, isEmpty);
    storage.failWrite = false;
    await tester.dragFrom(const Offset(8, 300), const Offset(150, 0));
    await tester.pumpAndSettle();
    expect(find.byType(ReaderScreen), findsNothing);
    expect(find.text('阅读入口'), findsOneWidget);
    expect(client.positions, hasLength(1));
  }, variant: TargetPlatformVariant.only(TargetPlatform.iOS));

  testWidgets('桌面拖动翻页后保持当前页，不自动翻页', (tester) async {
    await pumpReader(tester, width: 1200);
    await tester.fling(find.byType(ReaderScreen), const Offset(-300, 0), 1000);
    await settleReader(tester);
    expectPage(tester, 2);
    await tester.pump(const Duration(seconds: 6));
    expectPage(tester, 2);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('下一本目录与首章列表先后失败，重试仍从同一本开始', (t) async {
    var id = 1, details = 0, lists = 0;
    await pumpReader(
      t,
      width: 1200,
      onNextComic: () async {
        id = 2;
        return const Comic(id: 2, title: '第二本');
      },
      loadDetail: () async {
        if (id == 2 && ++details == 1) throw StateError('目录超时');
        return ComicDetail(
          comic: Comic(id: id, title: '书$id'),
          chapters: [Chapter(id: id, title: '章节$id', sortOrder: 0)],
          favorited: false,
          authorFavorited: false,
        );
      },
      loadImages: (chapter) async {
        if (chapter == 2 && ++lists == 1) throw StateError('首章超时');
        return [
          ImageItem(
            id: chapter,
            filename: '1.jpg',
            pageNumber: 0,
            url: 'http://example.com/$chapter/1.jpg',
            width: 800,
            height: 1200,
          ),
        ];
      },
    );
    for (final expected in [1, 1, 2]) {
      await openReaderMenu(t);
      await t.tap(find.text('下一本').last);
      await settleReader(t);
      expect(
        t.widget<ReaderPageImage>(find.byType(ReaderPageImage)).image.id,
        expected,
      );
    }
    expect(lists, 2);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));
  testWidgets('换书请求失败后恢复按钮并可再次请求', (tester) async {
    var calls = 0;
    await pumpReader(
      tester,
      onNextComic: () async {
        calls++;
        if (calls == 1) throw Exception('续页失败');
        return null;
      },
    );
    await openReaderMenu(tester);
    await tester.tap(find.text('下一本'));
    await settleReader(tester);
    expect(calls, 1);
    expect(tester.takeException(), isNull);
    await openReaderMenu(tester);
    await tester.tap(find.text('下一本'));
    await settleReader(tester);
    expect(calls, 2);
    expect(tester.takeException(), isNull);
  });

  testWidgets('连续阅读重开同一张图恢复页内 50% 位置', (tester) async {
    SharedPreferences.setMockInitialValues({
      'comic.personal.v1:http://example.com':
          '{"book:1":{"anchor":{"chapter":1,"image":2,"fraction":0.5}}}',
    });
    await pumpReader(tester, initialPage: 2, initialImageId: 2);
    final scroll = firstVerticalScroll(tester);
    expect(scroll.pixels, closeTo(1500, 1));
    expectPage(tester, 3);
  });

  testWidgets('连续阅读初始偏移与页码一致，前后跳页保留页顶容差', (tester) async {
    await pumpReader(tester, initialPage: 5);
    expectPage(tester, 6);
    final scroll = readerScroll(tester);
    expect(scroll.pixels, closeTo(5 * 600, 1));
    for (final (offset, page) in [
      (598.0, 1),
      (599.0, 2),
      (600.0, 2),
      (3000.0, 6),
      (1799.0, 4),
      (0.0, 1),
    ]) {
      scroll.jumpTo(offset);
      await settleReader(tester);
      expectPage(tester, page);
    }
  });

  testWidgets('首屏预览不记进度，滚动后记录页码，进入后台才上传', (tester) async {
    await pumpReader(tester);
    expectPreview(tester);
    await tester.drag(find.byType(ListView), const Offset(0, -200));
    await tester.pump(const Duration(milliseconds: 600));
    await settleReader(tester);
    expectPage(tester, 1);
    await tester.drag(find.byType(ListView), const Offset(0, -620));
    await settleReader(tester);

    expectPage(tester, 2);
    final c = ProviderScope.containerOf(
      tester.element(find.byType(ReaderScreen)),
    );
    final client = c.read(apiClientProvider) as _ProgressClient;
    expect(client.positions, isEmpty);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    await settleReader(tester);
    expect(client.positions.single.pageNumber, 1);
    expect(c.read(readingProgressQueueProvider).requireValue, isEmpty);
    final library = c.read(personalProvider(client.baseUrl)).requireValue;
    expect(library.book(1)['state'], isNull);
    expect(library.status(1), ReadingState.unread);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
  });

  testWidgets('连续换书与返回保存当前漫画的章节和页码', (tester) async {
    final client = _ProgressClient();
    addTearDown(client.close);
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    var comicId = 1;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          serverSessionProvider.overrideWith(
            () => ServerSessionNotifier(initialUrl: 'http://example.com'),
          ),
          apiClientProvider.overrideWithValue(client),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => ComicDetail(
              comic: Comic(
                id: notifier.comicId,
                title: '漫画${notifier.comicId}',
              ),
              chapters: [
                Chapter(
                  id: notifier.comicId * 10,
                  title: '章节${notifier.comicId}',
                  sortOrder: 0,
                ),
              ],
              favorited: false,
              authorFavorited: false,
            ),
          ),
          chapterImagesProvider.overrideWith(
            (ref, id) async => [
              for (var page = 0; page < 3; page++)
                ImageItem(
                  id: id * 10 + page,
                  filename: '$page.png',
                  pageNumber: page,
                  url: 'http://example.com/$id/$page.png',
                  width: 800,
                  height: 1200,
                ),
            ],
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => ReaderScreen(
                      comicId: 1,
                      chapterId: 10,
                      title: '漫画1',
                      onNextComic: () async =>
                          Comic(id: ++comicId, title: '漫画$comicId'),
                    ),
                  ),
                ),
                child: const Text('开始阅读'),
              ),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('开始阅读'));
    await settleReader(tester);
    await openReaderMenu(tester);
    await tester.tap(find.text('下一本'));
    await settleReader(tester);
    // 在第二本翻到第 2 页，再切第三本。
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    await openReaderMenu(tester);
    await tester.tap(find.text('下一本'));
    await settleReader(tester);
    await openReaderSettings(tester);
    await tester.sendKeyEvent(LogicalKeyboardKey.escape);
    await settleReader(tester);
    expect(find.byType(ReaderScreen), findsNothing);
    expect(client.positions, [(comicId: 2, chapterId: 20, pageNumber: 1)]);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));
  testWidgets('桌面 Page Up 和 Page Down 换章并遵循章节边界', (tester) async {
    var nextComicCalls = 0;
    await pumpReader(
      tester,
      width: 1200,
      initialPage: 4,
      chapters: [
        for (var i = 1; i <= 3; i++)
          Chapter(id: i, title: '第$i话', sortOrder: i - 1),
      ],
      onNextComic: () async {
        nextComicCalls++;
        return null;
      },
    );
    Future<void> press(LogicalKeyboardKey key) async {
      await tester.sendKeyEvent(key);
      await settleReader(tester);
    }

    await press(LogicalKeyboardKey.pageUp);
    expectChapter(tester, 1);
    expectPage(tester, 5);
    await press(LogicalKeyboardKey.pageDown);
    expectChapter(tester, 2);
    expectPage(tester, 1);
    await press(LogicalKeyboardKey.arrowRight);
    expectPage(tester, 2);
    await openReaderMenu(tester);
    await tester.tap(
      find.descendant(
        of: find.byType(ReaderProgressBar),
        matching: find.byType(Slider),
      ),
    );
    await tester.tap(find.byTooltip('关闭阅读设置'));
    await settleReader(tester);
    await press(LogicalKeyboardKey.pageUp);
    expectChapter(tester, 1);
    expectPage(tester, 1);
    await press(LogicalKeyboardKey.pageDown);
    await press(LogicalKeyboardKey.pageDown);
    expectChapter(tester, 3);
    await press(LogicalKeyboardKey.end);
    expectPage(tester, 10);
    await press(LogicalKeyboardKey.pageDown);
    expectChapter(tester, 3);
    expectPage(tester, 10);
    expect(nextComicCalls, 0);
    await press(LogicalKeyboardKey.home);
    await press(LogicalKeyboardKey.space);
    expectPage(tester, 2);
    await press(LogicalKeyboardKey.arrowLeft);
    expectPage(tester, 1);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('单章节 Page Up 和 Page Down 不改变页码', (tester) async {
    await pumpReader(tester, width: 1200, initialPage: 4);
    for (final key in [
      LogicalKeyboardKey.pageUp,
      LogicalKeyboardKey.pageDown,
    ]) {
      await tester.sendKeyEvent(key);
      await settleReader(tester);
      expectPage(tester, 5);
    }
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面显示命中相邻预加载尺寸缓存，同档窗口调整复用', (tester) async {
    await pumpReader(tester, width: 1200);
    const url = 'http://example.com/0.jpg?v=1-1';
    final image = tester.widget<Image>(find.byType(Image).first);
    final provider = image.image as DisplaySizedNetworkImage;
    expect(provider.fit, BoxFit.contain);
    final viewport = tester.getSize(
      find
          .ancestor(
            of: find.byType(Image).first,
            matching: find.byType(LayoutBuilder),
          )
          .first,
    );
    final expected = displayImageProvider(
      url,
      logicalSize: viewport,
      devicePixelRatio: 1,
      fit: BoxFit.contain,
    );
    final key = await provider.obtainKey(ImageConfiguration.empty);
    expect(key, await expected.obtainKey(ImageConfiguration.empty));
    expect(imageHttp.requests['http://example.com/1.jpg?v=1-1'], 1);
    expect(imageHttp.requests['http://example.com/2.jpg?v=1-1'], 1);
    expect(imageHttp.requests['http://example.com/3.jpg?v=1-1'], isNull);
    expect(
      PaintingBinding.instance.imageCache.containsKey(NetworkImage(url)),
      isFalse,
    );
    tester.view.physicalSize = const Size(1100, 800);
    await settleReader(tester);
    final resized = tester.widget<Image>(find.byType(Image).first).image;
    expect(await resized.obtainKey(ImageConfiguration.empty), key);
    expect(imageHttp.requests[url], 1);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    expect(imageHttp.requests['http://example.com/1.jpg?v=1-1'], 1);
    expectPage(tester, 2);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面与移动布局切换保留当前页和本机断点', (tester) async {
    await pumpReader(tester, width: 1200);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    tester.view.physicalSize = const Size(400, 800);
    await settleReader(tester);
    expectPage(tester, 2);
    final provider =
        tester.widget<Image>(find.byType(Image).first).image
            as DisplaySizedNetworkImage;
    expect(provider.fit, BoxFit.fitWidth);
    expect(provider.height, isNull);
    tester.view.physicalSize = const Size(450, 800);
    await settleReader(tester);
    expectPage(tester, 2);
    tester.view.physicalSize = const Size(1100, 800);
    await settleReader(tester);
    await tester.sendKeyEvent(LogicalKeyboardKey.arrowRight);
    await settleReader(tester);
    tester.view.physicalSize = const Size(400, 800);
    await settleReader(tester);
    expectPage(tester, 3);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  for (final width in [400.0, 1200.0]) {
    testWidgets('缩图失败重试清实际缓存并重新请求（宽 $width）', (tester) async {
      const url = 'http://example.com/0.jpg?v=1-1';
      imageHttp.failures.add(url);
      await pumpReader(tester, width: width);
      expect(find.text('点击重试'), findsOneWidget);
      final provider = tester.widget<Image>(find.byType(Image).first).image;
      imageHttp.failures.remove(url);
      // 在错误页面保持不变时模拟预加载获得了有效尺寸缓存。
      await tester.runAsync(
        () => precacheImage(
          provider,
          tester.element(find.byType(ReaderScreen)),
          onError: (error, stack) {},
        ),
      );
      final key = await provider.obtainKey(ImageConfiguration.empty);
      expect(PaintingBinding.instance.imageCache.containsKey(key), isTrue);
      final before = imageHttp.requests[url]!;
      await tester.tap(find.text('点击重试'));
      await tester.pump(const Duration(milliseconds: 350));
      await settleReader(tester);
      expect(imageHttp.requests[url], before + 1);
      expect(find.text('点击重试'), findsNothing);
    }, variant: TargetPlatformVariant.only(TargetPlatform.windows));
  }
}

class _ProgressClient extends ApiClient {
  _ProgressClient() : super(baseUrl: 'http://example.com', generation: 0);

  bool failSync = false;
  final positions = <({int comicId, int chapterId, int pageNumber})>[];
  final revisions = <int, int>{};

  @override
  Future<int> getProgressRevision(int comicId) async {
    if (failSync) throw StateError('断网');
    return revisions[comicId] ?? 0;
  }

  @override
  Future<void> updateProgress({
    required int comicId,
    required int chapterId,
    required int pageNumber,
    required int expectedRevision,
    int? imageId,
  }) async {
    if (expectedRevision != (revisions[comicId] ?? 0)) {
      throw StateError('版本冲突');
    }
    revisions[comicId] = expectedRevision + 1;
    positions.add((
      comicId: comicId,
      chapterId: chapterId,
      pageNumber: pageNumber,
    ));
  }
}

class _DimensionProgressClient extends _ProgressClient {
  int dimensionRequests = 0;
  @override
  Future<List<ImageItem>> getChapterImages(
    int chapterId, {
    List<int>? dimensions,
  }) {
    if (dimensions != null) dimensionRequests++;
    return Future.value([]);
  }
}
