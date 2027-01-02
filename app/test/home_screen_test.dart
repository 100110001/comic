import 'package:comic/models/chapter.dart';
import 'package:comic/models/comic.dart';
import 'package:comic/models/favorite_author.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/reader_providers.dart';
import 'package:comic/providers/reading_progress_provider.dart';

import 'helpers/progress_storage.dart';

import 'package:comic/screens/home_screen.dart';
import 'package:comic/main.dart';
import 'package:comic/platform.dart';
import 'package:comic/screens/detail_screen.dart';
import 'package:comic/screens/reader_screen.dart';
import 'package:comic/theme.dart';
import 'package:comic/widgets/comic_grid.dart';
import 'package:comic/widgets/reading_lists.dart';
import 'package:comic/widgets/window_title_bar.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _EmptyLibrary extends RandomLibraryNotifier {
  @override
  Future<RandomLibraryState> build() async => const RandomLibraryState(
    seed: 1,
    pageOffset: 1,
    total: 0,
    pageSize: 30,
    comics: [],
  );
}

class _SmallLibrary extends RandomLibraryNotifier {
  @override
  Future<RandomLibraryState> build() async => RandomLibraryState(
    sort: ref.watch(librarySortProvider),
    seed: 1,
    pageOffset: 1,
    total: 2,
    pageSize: 30,
    comics: const [
      Comic(id: 1, title: '第一本'),
      Comic(id: 2, title: '第二本'),
    ],
  );
}

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  if (const bool.fromEnvironment('COMIC_BENCHMARK')) {
    testWidgets('基线：首页网格', (tester) async {
      for (var i = 0; i < 5; i++) {
        await tester.pumpWidget(const SizedBox.shrink());
        final watch = Stopwatch()..start();
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              progressStorageProvider.overrideWithValue(
                MemoryProgressStorage(),
              ),
              randomLibraryProvider.overrideWith(_SmallLibrary.new),
              recentReadingProvider.overrideWith((ref) async => []),
            ],
            child: MaterialApp(
              theme: buildAppTheme(Brightness.light),
              home: const HomeScreen(),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('第一本'), findsOneWidget);
        debugPrint('BENCH home $i ${watch.elapsedMilliseconds}');
      }
    });
  }

  Future<void> pumpShell(WidgetTester tester, {required bool desktop}) async {
    final shell = desktop ? const DesktopShell() : const MobileShell();
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          if (desktop)
            randomLibraryProvider.overrideWith(_EmptyLibrary.new)
          else
            randomLibraryProvider.overrideWith(_SmallLibrary.new),
          recentReadingProvider.overrideWith((ref) async => []),
          favoritesProvider.overrideWithBuild((ref, notifier) async => []),
          favoriteAuthorsProvider.overrideWithBuild(
            (ref, notifier) async => [],
          ),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => ComicDetail(
              comic: Comic(id: notifier.comicId, title: '第一本'),
              chapters: const [Chapter(id: 10, title: '第一话', sortOrder: 0)],
              favorited: false,
              authorFavorited: false,
            ),
          ),
          chapterImagesProvider.overrideWith((ref, id) async => []),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: isWindowsPlatform
              ? Column(
                  children: [
                    const WindowTitleBar(),
                    Expanded(child: shell),
                  ],
                )
              : shell,
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('Windows 仅在顶部标题栏显示应用图标和 Comic', (tester) async {
    await pumpShell(tester, desktop: true);
    final title = find.text('Comic');
    final icon = find.image(const AssetImage('web/icons/Icon-192.png'));
    expect(title, findsOneWidget);
    expect(icon, findsOneWidget);
    final bar = tester.getRect(find.byType(WindowTitleBar));
    expect(bar.contains(tester.getCenter(title)), isTrue);
    expect(bar.contains(tester.getCenter(icon)), isTrue);
    expect(tester.getRect(icon).right, lessThan(tester.getRect(title).left));
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面主区使用独立圆角边框，手机不占用额外空间', (tester) async {
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(kRadiusWorkspace),
      side: BorderSide(color: AppColors.light.border),
    );
    final frame = find.byWidgetPredicate(
      (widget) => widget is Material && widget.shape == shape,
    );
    await tester.binding.setSurfaceSize(const Size(720, 720));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await pumpShell(tester, desktop: true);
    expect(find.text('浏览'), findsNothing);
    expect(find.text('我的书库'), findsNothing);
    expect(find.text('私人漫画书库'), findsNothing);
    final icon = find.image(const AssetImage('web/icons/Icon-192.png'));
    expect(tester.getCenter(icon).dy, tester.getCenter(find.text('Comic')).dy);
    expect(tester.getRect(frame), const Rect.fromLTRB(216, 8, 712, 712));
    expect(tester.widget<Material>(frame).clipBehavior, Clip.antiAlias);
    await tester.tap(find.text('设置'));
    await tester.pump(const Duration(milliseconds: 80));
    expect(tester.getRect(frame), const Rect.fromLTRB(216, 8, 712, 712));
    await tester.pumpWidget(const SizedBox());
    await tester.binding.setSurfaceSize(const Size(390, 844));
    await pumpShell(tester, desktop: false);
    expect(frame, findsNothing);
  }, variant: TargetPlatformVariant.only(TargetPlatform.linux));

  testWidgets('手机我的使用等宽标签，横滑指示线拉伸后归位', (tester) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await pumpShell(tester, desktop: false);
    await tester.tap(find.text('我的'));
    await tester.pumpAndSettle();
    expect(find.text('我的书库'), findsNothing);
    final marker = find.byKey(const ValueKey('section-tab-indicator'));
    final tabs = [
      '最近阅读',
      '收藏',
      '收藏作者',
    ].map((t) => tester.getCenter(find.text(t)).dx).toList();
    expect(tabs[1] - tabs[0], closeTo(tabs[2] - tabs[1], 1));
    expect(tester.getSize(marker).width, closeTo(24, .1));
    expect(tester.getCenter(marker).dx, closeTo(tabs[0], 1));
    final drag = await tester.startGesture(const Offset(320, 350));
    await drag.moveBy(const Offset(-26, 0));
    await tester.pump();
    await drag.moveBy(const Offset(-195, 0));
    await tester.pump();
    expect(tester.getSize(marker).width, greaterThan(56));
    await drag.up();
    await tester.pumpAndSettle();
    await tester.tap(find.text('收藏作者'));
    await tester.pumpAndSettle();
    expect(tester.getSize(marker).width, closeTo(24, .1));
    expect(tester.getCenter(marker).dx, closeTo(tabs[2], 1));
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('超宽窗口首页网格和收藏作者书架延伸至主区两端', (tester) async {
    await tester.binding.setSurfaceSize(const Size(2560, 1080));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          randomLibraryProvider.overrideWith(_SmallLibrary.new),
          recentReadingProvider.overrideWith((ref) async => []),
          favoritesProvider.overrideWithBuild((ref, notifier) async => []),
          favoriteAuthorsProvider.overrideWithBuild(
            (ref, notifier) async => const [
              FavoriteAuthor(author: '测试作者', comicCount: 8),
            ],
          ),
          authorShelfPageProvider.overrideWithBuild(
            (ref, notifier) async => List.generate(
              8,
              (index) => Comic(id: index + 1, title: '作品$index'),
            ),
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const DesktopShell(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final grid = tester.getRect(
      find
          .descendant(
            of: find.byType(HomeScreen),
            matching: find.byType(GridView),
          )
          .first,
    );
    expect(find.text('随便看看'), findsNothing);
    expect(find.text('2 部漫画'), findsNothing);
    expect(find.byType(TextField), findsOneWidget);
    expect(grid.left, 216);
    expect(grid.right, 2560 - 8);
    for (final label in ['最近阅读', '收藏', '收藏作者']) {
      await tester.tap(find.text(label));
      await tester.pumpAndSettle();
      expect(find.text(label), findsOneWidget);
      expect(find.text('0 部漫画'), findsNothing);
      expect(find.text('1 位作者'), findsNothing);
    }
    expect(find.text('8 部作品'), findsOneWidget);
    final shelf = tester.getRect(
      find.byKey(const PageStorageKey('shelf:测试作者')),
    );
    expect(shelf.left, grid.left + 24);
    expect(shelf.right, grid.right - 24);
    expect(tester.getRect(find.text('测试作者')).left, shelf.left);
    expect(
      tester
          .getRect(
            find.descendant(
              of: find.byType(FavoriteAuthorsList),
              matching: find.widgetWithIcon(IconButton, Icons.chevron_right),
            ),
          )
          .right,
      closeTo(shelf.right, 1),
    );
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面导航保留首页搜索及设置中的输入状态', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1200, 900));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await pumpShell(tester, desktop: true);
    final originalHome = tester.state(find.byType(HomeScreen));
    await tester.enterText(find.byType(TextField).first, '保留的搜索');
    await tester.tap(find.text('设置'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.byType(TextField).first,
      'http://new.example.test',
    );
    await tester.tap(find.text('首页'));
    await tester.pumpAndSettle();
    expect(tester.state(find.byType(HomeScreen)), same(originalHome));
    expect(find.text('保留的搜索'), findsOneWidget);
    await tester.tap(find.text('设置'));
    await tester.pumpAndSettle();
    expect(find.text('http://new.example.test'), findsOneWidget);
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant.only(TargetPlatform.linux));

  testWidgets('首页合并发现，最近排序开读及章节入口保留列表会话', (tester) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await pumpShell(tester, desktop: false);
    expect(find.text('发现'), findsNothing);
    expect(find.byType(NavigationDestination), findsNWidgets(3));
    await tester.tap(find.byTooltip('排序和筛选'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('最近入库'));
    await tester.pumpAndSettle();
    expect(find.text('最少话数'), findsNothing);
    expect(tester.getBottomRight(find.text('应用筛选')).dy, greaterThan(770));
    await tester.tap(find.text('应用筛选'));
    await tester.pumpAndSettle();
    expect(find.byType(RefreshIndicator), findsWidgets);
    expect(find.text('换一批'), findsNothing);
    await tester.tap(find.text('第一本'));
    await tester.pumpAndSettle();
    final detail = tester.widget<DetailScreen>(find.byType(DetailScreen));
    expect(detail.readingSession?.recent, isTrue);
    expect((await detail.readingSession!.next(1))?.id, 2);
    await tester.ensureVisible(find.text('开始阅读'));
    await tester.tap(find.text('开始阅读'));
    await tester.pumpAndSettle();
    expect(
      tester.widget<ReaderScreen>(find.byType(ReaderScreen)).readingSession,
      same(detail.readingSession),
    );
    final context = tester.element(find.byType(ReaderScreen));
    Navigator.of(context).pop();
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('第一话').last);
    await tester.tap(find.text('第一话').last);
    await tester.pumpAndSettle();
    expect(
      tester.widget<ReaderScreen>(find.byType(ReaderScreen)).readingSession,
      same(detail.readingSession),
    );
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox());
  });

  testWidgets('续读提示5秒收起，同一位置刷新不重复，新位置重新提示', (tester) async {
    var page = 5;
    final container = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
        randomLibraryProvider.overrideWith(_EmptyLibrary.new),
        recentReadingProvider.overrideWith(
          (ref) async => [
            ReadingProgressEntry(
              comic: const Comic(id: 1, title: '续读测试漫画'),
              chapterId: 10,
              chapterTitle: '第一话',
              pageNumber: page,
            ),
          ],
        ),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const HomeScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.pump(const Duration(seconds: 4));
    expect(find.text('继续阅读').hitTestable(), findsOneWidget);
    expect(
      tester.widget<ComicGrid>(find.byType(ComicGrid)).bottomPadding,
      greaterThan(0),
    );
    await tester.pump(const Duration(seconds: 1));
    expect(find.text('继续阅读'), findsNothing);
    expect(tester.widget<ComicGrid>(find.byType(ComicGrid)).bottomPadding, 0);
    container.invalidate(recentReadingProvider);
    await tester.pumpAndSettle();
    expect(find.text('继续阅读'), findsNothing);
    page = 6;
    container.invalidate(recentReadingProvider);
    await tester.pumpAndSettle();
    expect(find.text('继续阅读'), findsOneWidget);
    expect(find.text('第一话 · 第7页'), findsOneWidget);
    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump(const Duration(seconds: 5));
    expect(tester.takeException(), isNull);
  });

  testWidgets('页大小按实际内容宽度计算并随布局变化更新', (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final width = ValueNotifier<double>(550);
    addTearDown(width.dispose);
    final container = ProviderContainer(
      overrides: [
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
        randomLibraryProvider.overrideWith(_EmptyLibrary.new),
        recentReadingProvider.overrideWith((ref) async => []),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          home: ValueListenableBuilder<double>(
            valueListenable: width,
            builder: (context, value, child) => Align(
              child: SizedBox(width: value, child: const HomeScreen()),
            ),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(container.read(randomLibraryProvider).requireValue.pageSize, 18);
    width.value = 950;
    await tester.pumpAndSettle();
    expect(container.read(randomLibraryProvider).requireValue.pageSize, 30);
    expect(find.byType(CircularProgressIndicator), findsNothing);
  });
}
