import 'dart:ui' show PointerDeviceKind;

import 'package:comic/widgets/reading_lists.dart';
import 'package:comic/widgets/press_feedback.dart';
import 'package:comic/widgets/choice_strip.dart';
import 'package:comic/widgets/theme_picker.dart';
import 'package:comic/providers/settings_provider.dart';
import 'package:flutter/services.dart';
import 'package:comic/models/chapter.dart';
import 'package:comic/utils/display_title.dart';
import 'package:comic/widgets/display_network_image.dart';
import 'package:comic/widgets/page_heading.dart';
import 'package:comic/models/comic.dart';
import 'package:comic/models/favorite_author.dart';
import 'package:comic/screens/discovery_screen.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/reader_providers.dart';
import 'package:comic/providers/reading_progress_provider.dart';

import 'helpers/material_finders.dart';
import 'helpers/progress_storage.dart';

import 'package:comic/screens/detail_screen.dart';
import 'package:comic/screens/home_screen.dart';
import 'package:comic/screens/settings_screen.dart';
import 'package:comic/screens/reader_screen.dart';
import 'package:comic/theme.dart';
import 'package:comic/widgets/comic_grid.dart';
import 'package:comic/widgets/comic_card.dart';
import 'package:comic/widgets/loading_placeholders.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:package_info_plus/package_info_plus.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _PreviewLibrary extends RandomLibraryNotifier {
  @override
  Future<RandomLibraryState> build() async => const RandomLibraryState(
    seed: 1,
    pageOffset: 1,
    total: 6,
    pageSize: 12,
    comics: [
      Comic(id: 1, title: '测试漫画'),
      Comic(id: 2, title: '第二本'),
      Comic(id: 3, title: '第三本'),
      Comic(id: 4, title: '第四本'),
      Comic(id: 5, title: '第五本'),
      Comic(id: 6, title: '第六本'),
    ],
  );
}

void main() {
  test('标题只解码一层实体，不解析标签或无效码位', () {
    expect(displayTitle('第1&#x20;話'), '第1 話');
    expect(displayTitle('A&#039;s &amp; &#x4e66; <test>'), "A's & 书 <test>");
    expect(
      displayTitle('&amp;lt; &#xD800; &#99999999;'),
      '&lt; &#xD800; &#99999999;',
    );
  });
  testWidgets('页头与作者行的标题、数量和箭头按中心对齐', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(Brightness.dark),
        home: const Scaffold(
          body: Column(
            children: [
              PageHeading(title: '最近更新', subtitle: '1261 部漫画'),
              HeadingLabel(title: '白石紬', subtitle: '20 部作品', showChevron: true),
            ],
          ),
        ),
      ),
    );
    double center(String text) => tester.getCenter(find.text(text)).dy;
    expect(center('最近更新'), closeTo(center('1261 部漫画'), 0.01));
    expect(center('白石紬'), closeTo(center('20 部作品'), 0.01));
    expect(
      tester.getCenter(find.byIcon(Icons.chevron_right)).dy,
      closeTo(center('白石紬'), 0.01),
    );
  });
  test('深浅主题使用偶数字号，标题、正文和按钮共用内置字体', () {
    for (final brightness in Brightness.values) {
      final theme = buildAppTheme(brightness);
      final t = theme.textTheme;
      for (final style in [
        t.displayLarge,
        t.displayMedium,
        t.displaySmall,
        t.headlineLarge,
        t.headlineMedium,
        t.headlineSmall,
        t.titleLarge,
        t.titleMedium,
        t.titleSmall,
        t.bodyLarge,
        t.bodyMedium,
        t.bodySmall,
        t.labelLarge,
        t.labelMedium,
        t.labelSmall,
      ]) {
        expect(style!.fontSize! % 2, 0);
      }
      expect(theme.textTheme.titleLarge?.fontFamily, appFontFamily);
      expect(theme.textTheme.bodyMedium?.fontFamily, appFontFamily);
      expect(
        theme.filledButtonTheme.style?.textStyle?.resolve({})?.fontFamily,
        appFontFamily,
      );
    }
  });
  testWidgets('最近阅读复用首页卡片，长短书名对齐且不单列续读', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.physicalSize = const Size(1100, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          recentReadingProvider.overrideWith(
            (ref) async => const [
              ReadingProgressEntry(
                comic: Comic(
                  id: 1,
                  title: '短标题',
                  author: '甲',
                  chapterCount: 1,
                  imageCount: 45,
                ),
                chapterId: 10,
                chapterTitle: '第一话',
                pageNumber: 1,
              ),
              ReadingProgressEntry(
                comic: Comic(
                  id: 2,
                  title: '很长的漫画标题一定需要两行显示还有很多文字',
                  author: '乙',
                ),
                chapterId: 20,
                chapterTitle: '第二话',
                pageNumber: 1,
              ),
            ],
          ),
          favoritesProvider.overrideWithBuild((ref, notifier) async => []),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          home: const Scaffold(body: RecentReadingList()),
        ),
      ),
    );
    await tester.pumpAndSettle();
    Rect card(String text) => tester.getRect(
      find.ancestor(of: find.text(text), matching: find.byType(Material)).first,
    );
    expect(card('甲').top, card('乙').top);
    expect(card('甲').bottom, card('乙').bottom);
    expect(find.byType(ComicCard), findsNWidgets(2));
    final counts = find.text('1 话 · 45 页');
    expect(counts, findsOneWidget);
    expect(
      tester.getCenter(counts).dy,
      closeTo(tester.getCenter(find.text('甲')).dy, 1),
    );
    expect(
      tester.getRect(counts).left,
      greaterThan(tester.getRect(find.text('甲')).right),
    );
    expect(find.text('第一话'), findsNothing);
    expect(find.byTooltip('续读'), findsNothing);
    expect(tester.takeException(), isNull);
  });
  testWidgets(
    '详情始终上下排列，展示已存页码且不请求续读图片',
    (tester) async {
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      for (final width in [390.0, 800.0, 1200.0, 1920.0]) {
        tester.view.physicalSize = Size(width, 800);
        var imageRequests = 0;
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              progressStorageProvider.overrideWithValue(
                MemoryProgressStorage(),
              ),
              comicDetailProvider.overrideWithBuild(
                (ref, notifier) async => ComicDetail(
                  comic: const Comic(id: 1, title: '测试漫画'),
                  chapters: const [
                    Chapter(id: 10, title: '第一话', sortOrder: 0, imageCount: 2),
                  ],
                  favorited: false,
                  authorFavorited: false,
                  progress: (
                    chapterId: 10,
                    pageNumber: 1,
                    imageId: 22,
                    revision: null,
                  ),
                ),
              ),
              chapterImagesProvider.overrideWith((ref, id) async {
                imageRequests++;
                return [];
              }),
            ],
            child: MaterialApp(
              theme: buildAppTheme(Brightness.dark),
              home: const DetailScreen(comicId: 1),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('正序'), findsNothing);
        expect(find.text('2 张'), findsOneWidget);
        expect(
          tester.getTopLeft(find.text('章节目录')).dy,
          greaterThan(tester.getBottomLeft(find.text('继续阅读')).dy),
        );
        final read = tester.getRect(
          find.ancestor(
            of: find.text('继续阅读'),
            matching: find.byWidgetPredicate(
              (widget) => widget is FilledButton,
            ),
          ),
        );
        final favorite = tester.getRect(
          find.ancestor(
            of: find.text('收藏漫画'),
            matching: find.byWidgetPredicate(
              (widget) => widget is OutlinedButton,
            ),
          ),
        );
        expect(read.width, closeTo(favorite.width, 1));
        expect(favorite.left - read.right, AppSpacing.xs);
        for (final label in ['继续阅读', '收藏漫画']) {
          final surface = find
              .ancestor(of: find.text(label), matching: find.byType(Material))
              .first;
          expect(tester.getSize(surface).height, ControlSize.height);
        }
        final android =
            Theme.of(tester.element(find.text('继续阅读'))).platform ==
            TargetPlatform.android;
        expect(read.height, ControlSize.height);
        expect(favorite.height, ControlSize.height);
        if (width < 720 || android) {
          final content = tester.getRect(find.byType(CustomScrollView));
          expect(read.left, content.left);
          expect(favorite.right, content.right);
        } else {
          expect(read.width, lessThan(160));
        }
        expect(find.byType(CustomScrollView), findsOneWidget);
        expect(find.byType(DisplayNetworkImage), findsNothing);
        expect(find.text('上次读到第 2 页'), findsOneWidget);
        expect(imageRequests, 0);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
      }
    },
    variant: const TargetPlatformVariant({
      TargetPlatform.windows,
      TargetPlatform.android,
    }),
  );

  testWidgets('桌面单行控件统一高 32，托盘开关可点击、键盘切换和拖动', (tester) async {
    SharedPreferences.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Comic',
      packageName: 'comic',
      version: '1',
      buildNumber: '1',
      buildSignature: '',
    );
    tester.view.physicalSize = const Size(1480, 980);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          home: const SettingsScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final border = InputDecorator.containerOf(
      tester.element(find.byType(EditableText)),
    )!;
    final field = border.localToGlobal(Offset.zero) & border.size;
    expect(find.text('设置'), findsNothing);
    final headings = [
      '外观与窗口',
      '阅读设置',
      '漫画服务器',
      '关于',
    ].map((title) => tester.getTopLeft(find.text(title))).toList();
    for (var i = 1; i < headings.length; i++) {
      expect(headings[i].dx, headings.first.dx);
      expect(headings[i].dy, greaterThan(headings[i - 1].dy));
    }
    expect(tester.getTopLeft(find.byType(ThemePicker)).dx, field.left);
    expect(field.left, greaterThan(headings.first.dx));
    expect(
      tester.getTopLeft(find.byType(ChoiceStrip<ReadingDirection>)).dx,
      greaterThan(field.left),
    );
    expect(
      tester.getSize(find.byType(ChoiceStrip<ReadingDirection>)).height,
      32,
    );
    final segment = find
        .ancestor(of: find.text('从左到右'), matching: find.byType(InkWell))
        .first;
    expect(tester.getSize(segment).height, 28);
    final tray = find.text('关闭窗口时最小化到托盘');
    final track = find.descendant(
      of: find.widgetWithText(ListTile, '关闭窗口时最小化到托盘'),
      matching: find.byType(AnimatedContainer),
    );
    expect(tester.getSize(track), const Size(40, 24));
    await tester.tap(track);
    await tester.pumpAndSettle();
    expect(await loadCloseToTray(), isFalse);
    Focus.of(tester.element(tray)).requestFocus();
    await tester.pumpAndSettle();
    await tester.sendKeyEvent(LogicalKeyboardKey.space);
    await tester.pumpAndSettle();
    expect(await loadCloseToTray(), isTrue);
    await tester.drag(track, const Offset(-32, 0));
    await tester.pumpAndSettle();
    expect(await loadCloseToTray(), isFalse);
    for (final label in ['测试连接', '保存']) {
      final button = find
          .ancestor(of: find.text(label), matching: find.byType(Material))
          .first;
      final rect = tester.getRect(button);
      expect(rect.height, 32);
      expect(rect.top, field.top);
      expect(rect.bottom, field.bottom);
    }
    for (final label in ['检查更新', 'GitHub']) {
      final button = find
          .ancestor(of: find.text(label), matching: find.byType(Material))
          .first;
      expect(tester.getSize(button).height, 32);
    }
    expect(
      tester.widget<TextField>(find.byType(TextField)).style?.fontSize,
      14,
    );
    expect(tester.takeException(), isNull);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('加载骨架在深浅主题、窄矮窗口及大字体下保持可用', (tester) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    for (final brightness in Brightness.values) {
      for (final size in [const Size(320, 280), const Size(1200, 700)]) {
        tester.view.physicalSize = size;
        for (final child in <Widget>[
          const ComicGrid(comics: [], loading: true),
          const ComicInfoSkeleton(chapters: true),
          const ReadingListSkeleton(),
          const ImageLoadingPlaceholder(),
        ]) {
          await tester.pumpWidget(
            MaterialApp(
              theme: buildAppTheme(brightness),
              home: MediaQuery(
                data: const MediaQueryData(
                  textScaler: TextScaler.linear(2),
                  disableAnimations: true,
                ),
                child: Scaffold(body: child),
              ),
            ),
          );
          await tester.pumpAndSettle();
          expect(tester.takeException(), isNull);
          expect(tester.binding.hasScheduledFrame, isFalse);
        }
      }
    }
  });
  testWidgets('收藏封面网格与作者作品卡片在窄屏和双倍字体下可导航', (tester) async {
    SharedPreferences.setMockInitialValues({});
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetDevicePixelRatio);
    addTearDown(tester.view.resetPhysicalSize);
    for (final width in [320.0, 950.0, 1440.0]) {
      tester.view.physicalSize = Size(width, 800);
      for (final scale in [1.0, 2.0]) {
        final container = ProviderContainer(
          overrides: [
            favoritesProvider.overrideWithBuild(
              (ref, notifier) async => const [
                Comic(id: 1, title: '收藏作品', author: '测试作者', favorited: true),
              ],
            ),
            favoriteAuthorsProvider.overrideWithBuild(
              (ref, notifier) async => const [
                FavoriteAuthor(author: '测试作者', comicCount: 2),
              ],
            ),
            authorShelfPageProvider.overrideWithBuild(
              (ref, notifier) async => const [
                Comic(
                  id: 1,
                  title: '《作者作品》',
                  author: '测试作者',
                  chapterCount: 12,
                  imageCount: 305,
                ),
              ],
            ),
            comicDetailProvider.overrideWithBuild(
              (ref, notifier) async => const ComicDetail(
                comic: Comic(id: 1, title: '漫画详情'),
                chapters: [],
                favorited: true,
                authorFavorited: true,
              ),
            ),
            progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          ],
        );
        Widget app(Widget child) => UncontrolledProviderScope(
          container: container,
          child: MaterialApp(
            theme: buildAppTheme(Brightness.dark),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(scale)),
              child: child!,
            ),
            home: Scaffold(body: child),
          ),
        );
        await tester.pumpWidget(app(const FavoritesList()));
        await tester.pumpAndSettle();
        expect(find.byType(ComicGrid), findsOneWidget);
        expect(find.byType(ComicCard), findsOneWidget);
        final favoriteSize = tester.getSize(find.byType(ComicCard));
        expect(find.text('测试作者'), findsOneWidget);
        expect(find.byTooltip('续读'), findsNothing);
        expect(
          tester.widget<ComicCard>(find.byType(ComicCard)).comic.favorited,
          isTrue,
        );
        await tester.tap(find.text('收藏作品'));
        await tester.pumpAndSettle();
        expect(find.byType(DetailScreen), findsOneWidget);
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        await tester.pumpWidget(app(const FavoriteAuthorsList()));
        await tester.pumpAndSettle();
        expect(find.text('作者作品'), findsOneWidget);
        expect(find.text('测试作者'), findsOneWidget);
        expect(
          tester.getSize(find.byType(ComicCard)).width,
          closeTo(favoriteSize.width, 0.01),
        );
        final title = tester.getRect(find.text('作者作品'));
        final counts = tester.getRect(find.text('12 话 · 305 页'));
        final shelfHeight = tester.getSize(find.byType(ComicCard)).height;
        if (width == 1440 && scale == 1) {
          expect(counts.center.dy, closeTo(title.center.dy, 1));
          expect(counts.left, greaterThan(title.right));
          expect(shelfHeight, lessThan(favoriteSize.height));
        } else {
          expect(counts.top, greaterThanOrEqualTo(title.bottom));
          expect(counts.left, closeTo(title.left, 0.01));
        }
        expect(
          tester.widget<Text>(find.text('作者作品')).style!.fontWeight,
          FontWeight.w600,
        );
        expect(tester.takeException(), isNull);
        expect(find.text('2 部作品'), findsOneWidget);
        expect(find.byTooltip('查看全部作品'), findsNothing);
        await tester.tap(find.text('测试作者'));
        await tester.pumpAndSettle();
        expect(
          tester.widget<DiscoveryScreen>(find.byType(DiscoveryScreen)).author,
          '测试作者',
        );
        expect(tester.takeException(), isNull);
        await tester.pumpWidget(const SizedBox());
        container.dispose();
      }
    }
  });

  testWidgets('最近阅读在 320px 和双倍字体下保留长标题与详情入口', (tester) async {
    tester.view.physicalSize = const Size(320, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          recentReadingProvider.overrideWith(
            (ref) async => const [
              ReadingProgressEntry(
                comic: Comic(
                  id: 1,
                  title: '需要两行显示的很长漫画标题还有更多文字',
                  author: '很长很长的作者名字',
                ),
                chapterId: 10,
                chapterTitle: '很长很长的章节名称',
                pageNumber: 3,
              ),
            ],
          ),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => const ComicDetail(
              comic: Comic(id: 1, title: '漫画详情'),
              chapters: [],
              favorited: false,
              authorFavorited: false,
            ),
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const MediaQuery(
            data: MediaQueryData(
              size: Size(320, 700),
              textScaler: TextScaler.linear(2),
            ),
            child: Scaffold(body: RecentReadingList()),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(ComicCard), findsOneWidget);
    expect(find.text('很长很长的章节名称'), findsNothing);
    expect(find.text('第4页'), findsNothing);
    expect(find.text('0 话 · 0 页'), findsNothing);
    await tester.tap(find.text('需要两行显示的很长漫画标题还有更多文字'));
    await tester.pumpAndSettle();
    expect(find.byType(DetailScreen), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('320px 手机首页放大字体后仍能使用刷新和续读', (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          randomLibraryProvider.overrideWith(_PreviewLibrary.new),
          recentReadingProvider.overrideWith(
            (ref) async => const [
              ReadingProgressEntry(
                comic: Comic(id: 1, title: '测试漫画'),
                chapterId: 10,
                chapterTitle: '第一话名字很长也需要正确截断',
                pageNumber: 2,
              ),
            ],
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const MediaQuery(
            data: MediaQueryData(
              size: Size(320, 568),
              textScaler: TextScaler.linear(2),
            ),
            child: HomeScreen(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(RefreshIndicator), findsWidgets);
    expect(find.text('继续阅读').hitTestable(), findsOneWidget);
    expect(comicGridColumns(320), 2);
    final scrollable = tester.state<ScrollableState>(
      find.byType(Scrollable).first,
    );
    scrollable.position.jumpTo(scrollable.position.maxScrollExtent);
    await tester.pumpAndSettle();
    final bar = find
        .ancestor(of: find.text('继续阅读'), matching: find.byType(Material))
        .first;
    expect(
      tester.getBottomRight(find.byType(ComicCard).last).dy,
      lessThanOrEqualTo(tester.getTopLeft(bar).dy),
    );
  });

  testWidgets('手机设置只显示一次地址，控件无额外外边距，选择面板可取消', (tester) async {
    SharedPreferences.setMockInitialValues({});
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          home: const SettingsScreen(),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('设置'), findsNothing);
    expect(find.textContaining('当前生效'), findsNothing);
    final input = find.byType(TextField);
    final field = tester.getRect(input);
    expect(field.height, 32);
    final actions = find.byWidgetPredicate(
      (widget) => widget is ButtonStyleButton,
    );
    for (final label in ['测试连接', '保存']) {
      final rect = tester.getRect(
        find.ancestor(of: find.text(label), matching: actions),
      );
      expect(rect.height, 32);
      expect(rect.top - field.bottom, 10);
      if (label == '保存') expect(rect.right, field.right);
    }
    await tester.enterText(input, 'http://draft.test');
    await tester.pumpAndSettle();
    expect(find.textContaining('当前生效'), findsOneWidget);
    expect(tester.getRect(input), field);
    expect(find.text('翻页方向'), findsNothing);
    await tester.tap(find.text('阅读模式'));
    await tester.pumpAndSettle();
    expect(find.text('双页阅读'), findsOneWidget);
    await tester.tap(find.byIcon(Icons.close));
    await tester.pumpAndSettle();
    expect(find.text('双页阅读'), findsNothing);
    expect(find.text('跟随设备'), findsOneWidget);
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('手机按钮换行后只在留白扩展点击范围，不抢占上一行', (tester) async {
    final taps = <String>[];
    await tester.pumpWidget(
      MaterialApp(
        theme: buildAppTheme(Brightness.light),
        home: Scaffold(
          body: Center(
            child: SizedBox(
              width: 100,
              child: Wrap(
                runSpacing: 4,
                children: [
                  for (final label in ['确认', '取消'])
                    FilledButton(
                      onPressed: () => taps.add(label),
                      child: Text(label),
                    ).withFeedback(),
                ],
              ),
            ),
          ),
        ),
      ),
    );
    final first = tester.getRect(find.widgetWithText(FilledButton, '确认'));
    final last = tester.getRect(find.widgetWithText(FilledButton, '取消'));
    expect(last.top - first.bottom, 4);
    await tester.tapAt(first.bottomCenter - const Offset(0, 2));
    await tester.pumpAndSettle();
    await tester.tapAt(last.topCenter - const Offset(0, 1));
    await tester.pumpAndSettle();
    expect(taps, ['确认', '取消']);
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('32 高按钮在父级空白内可点，短按立即执行，拖动复原，减少动画时不缩放', (tester) async {
    var taps = 0;
    for (final reduce in [false, true]) {
      await tester.pumpWidget(
        MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: MediaQuery(
            data: MediaQueryData(
              size: const Size(390, 844),
              disableAnimations: reduce,
            ),
            child: Scaffold(
              body: Center(
                child: FilledButton(
                  onPressed: () => taps++,
                  child: const Text('保存'),
                ).withFeedback(),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final button = find.byType(FilledButton);
      final rect = tester.getRect(button);
      expect(rect.height, 32);
      final motion = find
          .ancestor(of: button, matching: find.byType(AnimatedScale))
          .first;
      double scale() => tester.widget<AnimatedScale>(motion).scale;
      final count = taps;
      await tester.tapAt(rect.topCenter - const Offset(0, 7));
      expect(taps, count + 1);
      await tester.pump();
      expect(scale(), reduce ? 1 : .97);
      await tester.pump(const Duration(milliseconds: 100));
      expect(scale(), 1);
      final gesture = await tester.startGesture(rect.center);
      await tester.pump();
      await gesture.moveBy(const Offset(0, 30));
      await tester.pump();
      expect(scale(), 1);
      await gesture.cancel();
      expect(taps, count + 1);
      Focus.of(tester.element(find.text('保存'))).requestFocus();
      await tester.pumpAndSettle();
      await tester.sendKeyDownEvent(LogicalKeyboardKey.space);
      await tester.pump();
      expect(scale(), reduce ? 1 : .97);
      await tester.sendKeyUpEvent(LogicalKeyboardKey.space);
      await tester.pump(const Duration(milliseconds: 100));
      expect(taps, count + 2);
      expect(scale(), 1);
      await tester.pumpAndSettle();
    }
  }, variant: TargetPlatformVariant.only(TargetPlatform.android));

  testWidgets('手机设置的主题选项在放大字体时自动换行', (tester) async {
    SharedPreferences.setMockInitialValues({});
    PackageInfo.setMockInitialValues(
      appName: 'Comic',
      packageName: 'comic',
      version: '1.0.3',
      buildNumber: '1',
      buildSignature: '',
    );
    tester.view.physicalSize = const Size(320, 700);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    await tester.pumpWidget(
      ProviderScope(
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const MediaQuery(
            data: MediaQueryData(
              size: Size(320, 700),
              textScaler: TextScaler.linear(2),
            ),
            child: SettingsScreen(),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('跟随系统'),
      300,
      scrollable: find.byType(Scrollable).first,
    );
    expect(tester.takeException(), isNull);
    expect(find.text('跟随系统'), findsOneWidget);
    final choice = find
        .ancestor(of: find.text('跟随系统'), matching: find.byType(InkWell))
        .first;
    expect(tester.getSize(choice).height, greaterThanOrEqualTo(48));
    await tester.tap(find.text('阅读模式'));
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(
      find.text('双页阅读'),
      240,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.tap(find.text('双页阅读'));
    await tester.pumpAndSettle();
    expect(find.text('翻页方向'), findsOneWidget);
    expect(find.text('页面适配'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('鼠标悬停时网格和作者书架留出不同宽度的底色，封面不移动', (tester) async {
    const longName = '潮汐来信与下一次相遇的时间以及地点';
    final mouse = await tester.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: Offset.zero);
    addTearDown(mouse.removePointer);
    for (final showAuthor in [true, false]) {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            theme: buildAppTheme(Brightness.dark),
            home: Scaffold(
              body: Center(
                child: SizedBox(
                  width: 204,
                  child: ComicCard(
                    showAuthor: showAuthor,
                    onTap: () {},
                    comic: const Comic(
                      id: 1,
                      title: longName,
                      chapterCount: 12,
                      imageCount: 286,
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final card = find.byType(ComicCard);
      final cover = find.descendant(
        of: card,
        matching: find.byType(AspectRatio),
      );
      final before = tester.getRect(cover);
      BoxShadow backdrop() {
        final container = tester.widget<AnimatedContainer>(
          find
              .descendant(of: card, matching: find.byType(AnimatedContainer))
              .first,
        );
        return (container.decoration as BoxDecoration).boxShadow!.single;
      }

      expect(backdrop().color.a, 0);
      await mouse.moveTo(tester.getCenter(find.text(longName)));
      await tester.pump(const Duration(seconds: 1));
      expect(materialTooltip(longName), findsNothing);
      await tester.pumpAndSettle();
      expect(backdrop().color.a, closeTo(0.05, 0.001));
      expect(backdrop().spreadRadius, showAuthor ? 6 : 4);
      expect(tester.getRect(cover), before);
      await mouse.down(tester.getCenter(cover));
      await tester.pump(const Duration(milliseconds: 550));
      final scale = find
          .descendant(of: card, matching: find.byType(AnimatedScale))
          .first;
      expect(tester.widget<AnimatedScale>(scale).scale, .97);
      expect(backdrop().color.a, closeTo(.05, .001));
      expect(Theme.of(tester.element(card)).highlightColor, Colors.transparent);
      await mouse.cancel();
      await tester.pumpAndSettle();
      expect(tester.widget<AnimatedScale>(scale).scale, 1);
      await mouse.moveTo(Offset.zero);
      await tester.pumpAndSettle();
      expect(backdrop().color.a, 0);
    }
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('收藏页和展示卡片的角标大小与位置一致，透明边距仍可取消收藏', (tester) async {
    SharedPreferences.setMockInitialValues({});
    var removed = false;
    for (final interactive in [false, true]) {
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            theme: buildAppTheme(Brightness.dark),
            home: Scaffold(
              body: SizedBox(
                width: 168,
                child: ComicCard(
                  comic: const Comic(id: 1, title: '漫画', favorited: true),
                  onRemoveFavorite: interactive ? () => removed = true : null,
                ),
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();
      final corner = tester.getTopRight(find.byType(ComicCard));
      expect(find.byTooltip('漫画'), findsNothing);
      final heart = find.byIcon(Icons.favorite);
      expect(tester.getSize(heart), const Size.square(16));
      expect(tester.getCenter(heart), corner + const Offset(-22, 22));
      final badge = find
          .ancestor(of: heart, matching: find.byType(Container))
          .first;
      expect(tester.getSize(badge), const Size.square(28));
      final decoration =
          tester.widget<Container>(badge).decoration as BoxDecoration;
      expect(decoration.color, Colors.black.withValues(alpha: 0.45));
      await tester.tapAt(corner + const Offset(-39, 22));
      expect(removed, interactive);
    }
  });

  testWidgets('小屏和放大字体下单行标题与作者不溢出', (tester) async {
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    for (final width in [320.0, 390.0, 600.0, 950.0]) {
      tester.view.physicalSize = Size(width, 800);
      for (final scale in [1.0, 1.3, 2.0]) {
        await tester.pumpWidget(
          MaterialApp(
            theme: buildAppTheme(Brightness.light),
            home: MediaQuery(
              data: MediaQueryData(
                size: Size(width, 800),
                textScaler: TextScaler.linear(scale),
              ),
              child: const ProviderScope(
                child: Scaffold(
                  body: ComicGrid(
                    comics: [
                      Comic(
                        id: 1,
                        title: '这是一个仅显示单行而且可能被截断的漫画标题',
                        author: '很长很长的作者名称',
                        chapterCount: 12345,
                        imageCount: 987654,
                      ),
                      Comic(id: 2, title: '没有作者的漫画'),
                      Comic(id: 3, title: '收藏漫画', favorited: true),
                    ],
                    loading: false,
                  ),
                ),
              ),
            ),
          ),
        );
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull, reason: '宽度 $width，字体 $scale');
        final title = tester.widget<Text>(find.text('这是一个仅显示单行而且可能被截断的漫画标题'));
        expect(title.maxLines, 1);
        expect(title.overflow, TextOverflow.ellipsis);
        expect(materialTooltip('这是一个仅显示单行而且可能被截断的漫画标题'), findsOneWidget);
      }
    }
  });

  testWidgets('窄屏详情可滚动到末章且首次阅读进入首章节', (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final chapters = List.generate(
      100,
      (i) => Chapter(id: i + 10, title: '第${i + 1}话', sortOrder: i),
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => ComicDetail(
              comic: const Comic(
                id: 1,
                title: '很长的漫画标题也不应该让章节目录消失',
                author: '测试作者',
              ),
              chapters: chapters,
              favorited: false,
              authorFavorited: false,
            ),
          ),
          chapterImagesProvider.overrideWith((ref, id) async => []),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.dark),
          home: const DetailScreen(comicId: 1),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('第100话'), 500, maxScrolls: 30);
    expect(find.text('第100话').hitTestable(), findsOneWidget);
    expect(find.text('正序').hitTestable(), findsOneWidget);
    await tester.tap(find.text('正序'));
    await tester.pumpAndSettle();
    expect(find.text('倒序').hitTestable(), findsOneWidget);
    expect(find.text('第100话').hitTestable(), findsOneWidget);
    expect(
      tester.getTopLeft(find.text('第100话')).dy,
      lessThan(tester.getTopLeft(find.text('第99话')).dy),
    );
    expect(tester.takeException(), isNull);
    await tester.scrollUntilVisible(find.text('开始阅读'), -500, maxScrolls: 30);
    await tester.ensureVisible(find.text('开始阅读'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('开始阅读'));
    await tester.pumpAndSettle();
    final reader = tester.widget<ReaderScreen>(find.byType(ReaderScreen));
    expect(reader.chapterId, 10);
    expect(reader.initialPage, 0);
  });

  testWidgets('小屏双倍字号详情允许展开书名、两个按钮仍并排且保留当前章提示', (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    const title = '名字很长的漫画在双倍字号下也可以查看完整书名';
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => const ComicDetail(
              comic: Comic(
                id: 1,
                title: title,
                author: '测试作者',
                chapterCount: 2,
                imageCount: 1250,
              ),
              chapters: [
                Chapter(id: 10, title: '第1话', sortOrder: 0),
                Chapter(id: 11, title: '回程', sortOrder: 1, imageCount: 650),
              ],
              favorited: true,
              authorFavorited: true,
              progress: (
                chapterId: 11,
                pageNumber: 2,
                imageId: null,
                revision: null,
              ),
            ),
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const MediaQuery(
            data: MediaQueryData(
              size: Size(320, 568),
              textScaler: TextScaler.linear(2),
            ),
            child: DetailScreen(comicId: 1),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('展开'));
    await tester.pumpAndSettle();
    expect(tester.widget<Text>(find.text(title)).maxLines, isNull);
    await tester.ensureVisible(find.text('取消收藏'));
    await tester.pumpAndSettle();
    expect(
      tester.getCenter(find.text('继续阅读')).dy,
      tester.getCenter(find.text('取消收藏')).dy,
    );
    expect(find.text('上次读到第 3 页'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('上次读到这里'), 200);
    expect(find.text('第 2 话 · 650 张'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('空章节详情禁用首次阅读按钮', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => const ComicDetail(
              comic: Comic(id: 1, title: '暂无章节的漫画'),
              chapters: [],
              favorited: false,
              authorFavorited: false,
            ),
          ),
        ],
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: const DetailScreen(comicId: 1),
        ),
      ),
    );
    await tester.pumpAndSettle();
    final button = tester.widget<FilledButton>(
      find.ancestor(
        of: find.text('暂无章节'),
        matching: find.byWidgetPredicate((widget) => widget is FilledButton),
      ),
    );
    expect(button.onPressed, isNull);
    expect(tester.takeException(), isNull);
  });

  for (final validChapter in [true, false]) {
    testWidgets('详情续读${validChapter ? '优先本机位置' : '失效本机章节回退远端'}', (
      tester,
    ) async {
      final c = ProviderContainer(
        overrides: [
          progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
          comicDetailProvider.overrideWithBuild(
            (ref, notifier) async => const ComicDetail(
              comic: Comic(id: 1, title: '测试漫画'),
              chapters: [Chapter(id: 10, title: '第一话', sortOrder: 0)],
              favorited: false,
              authorFavorited: false,
              progress: (
                chapterId: 10,
                pageNumber: 3,
                imageId: null,
                revision: null,
              ),
            ),
          ),
          chapterImagesProvider.overrideWith((ref, id) async => []),
        ],
      );
      addTearDown(c.dispose);
      await c
          .read(readingProgressQueueProvider.notifier)
          .record(
            ReadingProgressEntry(
              comic: const Comic(id: 1, title: '测试漫画'),
              chapterId: validChapter ? 10 : 999,
              chapterTitle: '第一话',
              pageNumber: 7,
            ),
          );
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            theme: buildAppTheme(Brightness.dark),
            home: const DetailScreen(comicId: 1),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('上次读到第 ${validChapter ? 8 : 4} 页'), findsOneWidget);
      await tester.ensureVisible(find.text('继续阅读'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('继续阅读'));
      await tester.pumpAndSettle();
      final reader = tester.widget<ReaderScreen>(find.byType(ReaderScreen));
      expect(reader.chapterId, 10);
      expect(reader.initialPage, validChapter ? 7 : 3);
    });
  }
}
