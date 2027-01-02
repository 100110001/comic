import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:comic/providers/search_history_provider.dart';
import 'package:comic/providers/settings_provider.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/library_filters.dart';
import 'package:comic/providers/personal_library.dart';
import 'package:comic/providers/reading_progress_provider.dart';
import 'package:comic/screens/home_screen.dart';
import 'package:comic/main.dart' show ComicApp;
import 'package:comic/widgets/side_panel.dart';
import 'package:comic/widgets/theme_fade.dart';
import 'package:comic/widgets/choice_strip.dart';
import 'package:comic/widgets/theme_picker.dart';

import 'helpers/material_finders.dart';
import 'helpers/progress_storage.dart';

import 'package:comic/models/comic.dart';
import 'package:comic/providers/server_provider.dart';
import 'package:comic/screens/search_screen.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _SearchClient extends ApiClient {
  _SearchClient() : super(baseUrl: 'http://example.test', generation: 0);

  bool fail = true;
  List<Comic> results = const [];
  final keywords = <String>[];
  final pageSizes = <int>[];

  @override
  Future<({List<Comic> list, int total})> getComics({
    int pageOffset = 1,
    int pageSize = 20,
    String keyword = '',
    bool random = false,
    int? seed,
    bool recent = false,
    bool updated = false,
    String? author,
  }) async {
    keywords.add(keyword);
    pageSizes.add(pageSize);
    if (fail) throw Exception('测试搜索失败');
    return (list: results, total: results.length);
  }
}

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

ProviderContainer _historyContainer(
  _SearchClient client, {
  Future<SharedPreferences>? preferences,
}) => ProviderContainer(
  overrides: [
    apiClientProvider.overrideWithValue(client),
    serverSessionProvider.overrideWith(
      () => ServerSessionNotifier(initialUrl: 'http://example.test'),
    ),
    if (preferences != null)
      searchHistoryPreferencesProvider.overrideWithValue(preferences),
    progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
    randomLibraryProvider.overrideWith(_EmptyLibrary.new),
    recentReadingProvider.overrideWith((ref) async => []),
    favoritesProvider.overrideWithBuild((ref, notifier) async => []),
    favoriteAuthorsProvider.overrideWithBuild((ref, notifier) async => []),
  ],
);

Widget _historyApp(
  ProviderContainer container,
  Widget home, {
  bool largeText = false,
}) => UncontrolledProviderScope(
  container: container,
  child: MaterialApp(
    theme: buildAppTheme(Brightness.dark),
    builder: largeText
        ? (context, child) => MediaQuery(
            data: MediaQuery.of(context)
                .copyWith(textScaler: const TextScaler.linear(2)),
            child: child!,
          )
        : null,
    home: home,
  ),
);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));
  testWidgets('首页按阅读状态筛选失败时，重试重新读取本机书库', (tester) async {
    const key = 'comic.personal.v1:http://example.test';
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(key, '{');
    final client = _SearchClient()
      ..fail = false
      ..results = const [Comic(id: 1, title: '未读作品')];
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    container
        .read(libraryFiltersProvider.notifier)
        .apply(const LibraryFilters(status: ReadingState.unread));
    await tester.pumpWidget(_historyApp(container, const HomeScreen()));
    await tester.pumpAndSettle();
    await prefs.setString(key, '{}');
    await tester.tap(find.text('重试'));
    await tester.pumpAndSettle();
    expect(find.text('未读作品'), findsOneWidget);
  });
  testWidgets('切换深浅色淡出旧画面，保留设置输入与页面状态', (tester) async {
    tester.view.physicalSize = const Size(1440, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const ComicApp()),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('设置'));
    await tester.pumpAndSettle();
    final field = find.byType(TextField);
    await tester.enterText(field, 'http://draft.test');
    final strip = find.byType(ThemePicker);
    final dark = find.descendant(of: strip, matching: find.text('深色'));
    final light = find.descendant(of: strip, matching: find.text('浅色'));
    final backgrounds = <Color>{};
    final fade = find.descendant(
      of: find.byType(ThemeFade),
      // 只匹配铺满窗口的旧画面，排除常驻应用图标。
      matching: find.byWidgetPredicate(
        (widget) => widget is RawImage && widget.fit == BoxFit.fill,
      ),
    );
    expect(fade, findsNothing);
    // 跟随浅色系统切至显式浅色时，只有选项变动。
    await tester.tap(light);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 60));
    expect(fade, findsNothing);
    await tester.pumpAndSettle();
    await tester.tap(dark);
    for (var i = 0; i < 18; i++) {
      await tester.pump(const Duration(milliseconds: 16));
      backgrounds.add(tester.element(strip).appColors.bg);
      if (i == 5) {
        expect(fade, findsOneWidget);
        final opacity = find
            .ancestor(of: fade, matching: find.byType(Opacity))
            .first;
        expect(tester.widget<Opacity>(opacity).opacity, inExclusiveRange(0, 1));
      }
    }
    await tester.pumpAndSettle();
    expect(fade, findsNothing);
    expect(tester.element(strip).appColors.bg, AppColors.dark.bg);
    expect(
      tester.widget<TextField>(field).controller!.text,
      'http://draft.test',
    );
    expect(
      backgrounds.difference({AppColors.light.bg, AppColors.dark.bg}),
      isEmpty,
    );

    // 过渡层不截获输入，快速切回后也会释放旧画面。
    await tester.tap(light);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 48));
    expect(fade, findsOneWidget);
    await tester.tap(dark);
    await tester.pumpAndSettle();
    expect(tester.element(strip).appColors.bg, AppColors.dark.bg);
    expect(fade, findsNothing);

    tester.platformDispatcher.accessibilityFeaturesTestValue =
        const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(tester.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await tester.pumpAndSettle();
    await tester.tap(light);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 48));
    expect(tester.element(strip).appColors.bg, AppColors.light.bg);
    expect(fade, findsNothing);
    expect(tester.takeException(), isNull);
  }, variant: const TargetPlatformVariant({TargetPlatform.linux}));

  testWidgets('窄窗口打开阅读模式后切到桌面布局仍能保存选择', (tester) async {
    tester.view.physicalSize = const Size(600, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const ComicApp()),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('设置'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('阅读模式'));
    await tester.pumpAndSettle();
    tester.view.physicalSize = const Size(1440, 900);
    await tester.pumpAndSettle();
    final sheet = find.byType(BottomSheet);
    await tester.tap(find.descendant(of: sheet, matching: find.text('双页阅读')));
    await tester.pumpAndSettle();
    expect(sheet, findsNothing);
    expect(
      container.read(readerPreferencesProvider).mode,
      ReaderMode.doublePage,
    );
    expect((await loadReaderPreferences()).mode, ReaderMode.doublePage);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('桌面搜索缩到手机再恢复，结果、输入与会话不丢失', (tester) async {
    tester.view.physicalSize = const Size(1440, 900);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient()
      ..fail = false
      ..results = const [Comic(id: 101, title: '海边的来信')];
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(container: container, child: const ComicApp()),
    );
    await tester.pumpAndSettle();
    for (final label in ['换一批', '排序和筛选', '搜索历史']) {
      final button = iconButtonWithTooltip(label);
      expect(button, findsOneWidget);
      expect(TooltipVisibility.of(tester.element(button)), isFalse);
    }
    await tester.enterText(find.byType(TextField), '海边');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    for (final width in [390.0, 720.0, 1440.0]) {
      tester.view.physicalSize = Size(width, 900);
      await tester.pumpAndSettle();
      expect(find.text('搜索结果'), findsOneWidget);
      expect(find.text('海边的来信'), findsOneWidget);
      expect(
        tester.widget<TextField>(find.byType(TextField)).controller!.text,
        '海边',
      );
      expect(
        iconButtonWithTooltip('排序和筛选'),
        width < 720 ? findsNothing : findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    }
    expect(client.keywords, ['海边']);
    expect(
      MaterialLocalizations.of(tester.element(find.byType(HomeScreen)))
          .backButtonTooltip,
      '返回',
    );
  }, variant: const TargetPlatformVariant({TargetPlatform.linux}));

  testWidgets('桌面筛选抽屉与按钮等高对齐，启用筛选不移动搜索框', (tester) async {
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    await tester.pumpWidget(_historyApp(container, const HomeScreen()));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), '海边');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    final before = tester.getRect(find.byType(TextField));
    expect(before.height, 32);
    expect(tester.getSize(find.byTooltip('排序和筛选')), const Size.square(32));
    await tester.tap(find.byTooltip('排序和筛选'));
    await tester.pumpAndSettle();
    expect(tester.getSize(find.byType(SidePanel)).width, 460);
    expect(tester.getSize(find.byType(ChoiceStrip<LibrarySort>)).height, 32);
    for (final label in ['清空筛选', '应用筛选']) {
      expect(
        tester
            .getSize(
              find
                  .ancestor(
                    of: find.text(label),
                    matching: find.byType(Material),
                  )
                  .first,
            )
            .height,
        32,
      );
    }
    await tester.tap(find.text('更新优先'));
    await tester.tap(find.text('7 天'));
    await tester.tap(find.text('应用筛选'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('清空筛选'), findsOneWidget);
    expect(tester.getRect(find.byType(TextField)), before);
    expect(container.read(librarySortProvider), LibrarySort.updated);
    expect(container.read(libraryFiltersProvider).days, 7);
    await tester.tap(find.byTooltip('排序和筛选'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('清空筛选'));
    await tester.pumpAndSettle();
    expect(container.read(librarySortProvider), LibrarySort.random);
    expect(container.read(libraryFiltersProvider).active, isFalse);
    expect(find.byTooltip('清空筛选'), findsNothing);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '海边',
    );
    expect(find.text('搜索结果'), findsOneWidget);
    expect(tester.getRect(find.byType(TextField)), before);
    container.read(librarySortProvider.notifier).select(LibrarySort.recent);
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('清空筛选'));
    await tester.pumpAndSettle();
    expect(container.read(librarySortProvider), LibrarySort.random);
  }, variant: const TargetPlatformVariant({TargetPlatform.windows}));

  testWidgets('嵌套作者搜索返回后恢复原页面关键字与结果标题', (tester) async {
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    await tester.pumpWidget(
      _historyApp(container, const SearchScreen(initialKeyword: '原查询')),
    );
    await tester.pumpAndSettle();
    final context = tester.element(find.byType(SearchScreen));
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => const SearchScreen(initialKeyword: '作者查询'),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('「作者查询」 · 0 本漫画'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('「原查询」 · 0 本漫画'), findsOneWidget);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '原查询',
    );
    expect(client.keywords, ['原查询', '作者查询']);
    expect(tester.takeException(), isNull);
  });

  testWidgets('作者入口首帧后搜索，失败重试保留关键字', (tester) async {
    final client = _SearchClient();
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    await tester.pumpWidget(
      _historyApp(container, const SearchScreen(initialKeyword: '测试作者')),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(client.keywords, ['测试作者']);
    expect(find.text('重试'), findsOneWidget);
    expect(container.read(searchHistoryProvider).requireValue, ['测试作者']);
    await container
        .read(searchHistoryStoreProvider.notifier)
        .remember('http://example.test', '后来提交');
    client.fail = false;
    await tester.tap(find.text('重试'));
    await tester.pumpAndSettle();
    expect(client.keywords, ['测试作者', '测试作者']);
    expect(find.text('没有找到相关漫画'), findsOneWidget);
    expect(container.read(searchHistoryProvider).requireValue, [
      '后来提交',
      '测试作者',
    ]);
  });

  testWidgets('手机历史回填重搜，切换来源清空输入并显示对应历史', (tester) async {
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    final store = container.read(searchHistoryStoreProvider.notifier);
    await store.remember('http://example.test', '原服务器');
    await store.remember('http://other.test', '另一服务器');
    await tester.pumpWidget(_historyApp(container, const SearchScreen()));
    await tester.pumpAndSettle();
    expect(client.keywords, isEmpty);
    await tester.tap(find.text('原服务器'));
    await tester.pumpAndSettle();
    expect(client.keywords, ['原服务器']);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '原服务器',
    );
    await container
        .read(serverSessionProvider.notifier)
        .save('http://other.test');
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '',
    );
    expect(find.text('另一服务器'), findsOneWidget);
    expect(find.text('原服务器'), findsNothing);
  });

  testWidgets('手机搜索独立于首页筛选，点击单行历史仍按完整关键字查询', (tester) async {
    tester.view.physicalSize = const Size(390, 780);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    container
        .read(libraryFiltersProvider.notifier)
        .apply(const LibraryFilters(days: 7));
    final word = List.filled(6, '长标题测试').join();
    await container
        .read(searchHistoryStoreProvider.notifier)
        .remember('http://example.test', word);
    await tester.pumpWidget(_historyApp(container, const SearchScreen()));
    await tester.pumpAndSettle();
    expect(find.byTooltip('排序和筛选'), findsNothing);
    expect(find.byTooltip('清空筛选'), findsNothing);
    await tester.tap(find.text(word));
    await tester.pumpAndSettle();
    expect(client.keywords, [word]);
    expect(client.pageSizes, [30]);
    expect(find.byTooltip('排序和筛选'), findsNothing);
    expect(find.byTooltip('清空筛选'), findsNothing);
    expect(container.read(libraryFiltersProvider).days, 7);
  });

  testWidgets('窄屏大字体长词历史可删除与清空', (tester) async {
    tester.view.physicalSize = const Size(320, 568);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient();
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    final store = container.read(searchHistoryStoreProvider.notifier);
    await store.remember('http://example.test', '保留词');
    final longWord = List.filled(30, '很长的搜索关键字').join();
    await store.remember('http://example.test', longWord);
    await tester.pumpWidget(
      _historyApp(container, const SearchScreen(), largeText: true),
    );
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final label = tester.widget<Text>(find.text(longWord));
    expect(label.maxLines, 1);
    expect(label.overflow, TextOverflow.ellipsis);
    await tester.tap(find.byTooltip('删除历史：$longWord'));
    await tester.pumpAndSettle();
    expect(container.read(searchHistoryProvider).requireValue, ['保留词']);
    await tester.tap(find.text('清空'));
    await tester.pumpAndSettle();
    expect(container.read(searchHistoryProvider).requireValue, isEmpty);
    expect(find.text('输入关键字搜索漫画或作者'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('历史初始化等待不阻塞搜索请求', (tester) async {
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final preferences = Completer<SharedPreferences>();
    final container = _historyContainer(
      client,
      preferences: preferences.future,
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      _historyApp(container, const SearchScreen(initialKeyword: '立即搜索')),
    );
    await tester.pumpAndSettle();
    expect(client.keywords, ['立即搜索']);
    preferences.complete(await SharedPreferences.getInstance());
    await tester.pumpAndSettle();
    expect(container.read(searchHistoryProvider).requireValue, ['立即搜索']);
  });

  testWidgets('桌面历史面板回填搜索，刷新不重排，来源切换清空输入', (tester) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.windows;
    addTearDown(() => debugDefaultTargetPlatformOverride = null);
    tester.view.physicalSize = const Size(1200, 800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final client = _SearchClient()..fail = false;
    addTearDown(client.close);
    final container = _historyContainer(client);
    addTearDown(container.dispose);
    final store = container.read(searchHistoryStoreProvider.notifier);
    await store.remember('http://example.test', '桌面关键字');
    await tester.pumpWidget(_historyApp(container, const HomeScreen()));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('搜索历史'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('桌面关键字'));
    await tester.pumpAndSettle();
    expect(client.keywords, ['桌面关键字']);
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '桌面关键字',
    );
    await store.remember('http://example.test', '更新的词');
    await tester
        .widget<RefreshIndicator>(find.byType(RefreshIndicator))
        .onRefresh();
    await tester.pumpAndSettle();
    expect(client.keywords, ['桌面关键字', '桌面关键字']);
    expect(container.read(searchHistoryProvider).requireValue, [
      '更新的词',
      '桌面关键字',
    ]);
    await container
        .read(serverSessionProvider.notifier)
        .save('http://other.test');
    await tester.pumpAndSettle();
    expect(
      tester.widget<TextField>(find.byType(TextField)).controller!.text,
      '',
    );
    expect(tester.takeException(), isNull);
    await tester.pumpWidget(const SizedBox.shrink());
    debugDefaultTargetPlatformOverride = null;
  });
}
