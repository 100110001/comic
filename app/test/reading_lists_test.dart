import 'dart:async';
import 'dart:ui' show PointerDeviceKind;

import 'package:comic/models/comic.dart';
import 'package:comic/models/favorite_author.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/reading_progress_provider.dart';
import 'package:comic/providers/server_provider.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/theme.dart';
import 'package:comic/widgets/comic_card.dart';
import 'package:comic/widgets/reading_lists.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _CollectionClient extends ApiClient {
  _CollectionClient() : super(baseUrl: 'http://example.test', generation: 0);
  final comics = <Comic>[
    const Comic(id: 1, title: '第一本', favorited: true),
    const Comic(id: 2, title: '第二本', favorited: true),
  ];
  final authors = <FavoriteAuthor>[
    const FavoriteAuthor(author: '测试作者', comicCount: 2),
  ];
  Completer<void>? mutation;
  Completer<List<Comic>>? refresh;
  int mutations = 0;
  bool failRefresh = false;

  @override
  Future<List<Comic>> getFavorites() async {
    if (failRefresh) throw Exception('刷新失败');
    if (refresh != null) return refresh!.future;
    return List.of(comics);
  }

  @override
  Future<List<FavoriteAuthor>> getFavoriteAuthors() async => List.of(authors);

  @override
  Future<void> setFavorite(int comicId, bool favorited) async {
    mutations++;
    await mutation?.future;
    comics.removeWhere((comic) => comic.id == comicId);
    if (favorited) {
      comics.insert(0, Comic(id: comicId, title: '第一本', favorited: true));
    }
  }

  @override
  Future<void> setAuthorFavorite(String author, bool favorited) async {
    mutations++;
    await mutation?.future;
    authors.removeWhere((item) => item.author == author);
  }
}

void main() {
  late _CollectionClient client;
  late ProviderContainer container;
  setUp(() {
    client = _CollectionClient();
    container = ProviderContainer(
      overrides: [
        apiClientProvider.overrideWithValue(client),
        currentRecentReadingWithLocalProvider.overrideWithValue(
          const AsyncData([
            ReadingProgressEntry(
              comic: Comic(id: 1, title: '第一本'),
              chapterId: 1,
              chapterTitle: '第一话',
              pageNumber: 2,
            ),
            ReadingProgressEntry(
              comic: Comic(id: 3, title: '未收藏'),
              chapterId: 3,
              chapterTitle: '第三话',
              pageNumber: 0,
            ),
          ]),
        ),
        authorShelfPageProvider.overrideWithBuild(
          (ref, notifier) async => List.generate(
            authorShelfPageSize,
            (i) => Comic(id: i + 1, title: '作品$i'),
          ),
        ),
      ],
    );
  });
  tearDown(() {
    container.dispose();
    client.close();
  });

  Future<void> show(WidgetTester tester, Widget child) async {
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp(
          theme: buildAppTheme(Brightness.light),
          home: Scaffold(body: child),
        ),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('收藏网格和作者书架保留相同的底部留白', (tester) async {
    await show(tester, const FavoritesList());
    final grid = tester.widget<GridView>(find.byType(GridView));
    expect(grid.padding?.resolve(TextDirection.ltr).bottom, 32);
    await show(tester, const FavoriteAuthorsList());
    final list = tester
        .widgetList<ListView>(find.byType(ListView))
        .singleWhere((view) => view.scrollDirection == Axis.vertical);
    expect(list.padding?.resolve(TextDirection.ltr).bottom, 32);
  });

  testWidgets('收藏页直接取消、等待禁用、失败保留并允许重试', (tester) async {
    await show(tester, const FavoritesList());
    client.mutation = Completer<void>();
    await tester.tap(find.byTooltip('取消收藏').first);
    await tester.pump();
    expect(find.byTooltip('正在取消收藏'), findsOneWidget);
    expect(client.mutations, 1);
    expect(find.byType(ComicCard), findsNWidgets(2));
    client.mutation!.completeError(Exception('网络失败'));
    await tester.pumpAndSettle();
    expect(find.text('取消收藏失败'), findsOneWidget);
    expect(find.byType(ComicCard), findsNWidgets(2));

    client.mutation = null;
    await tester.tap(find.byTooltip('取消收藏').first);
    await tester.pumpAndSettle();
    expect(find.text('第一本'), findsNothing);
    expect(find.text('第二本'), findsOneWidget);
    expect(find.byType(ComicCard), findsOneWidget);
    await tester.tap(find.byTooltip('取消收藏'));
    await tester.pumpAndSettle();
    expect(find.text('暂无收藏'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  testWidgets('最近阅读只能取消已收藏作品，保留阅读位置并可撤销', (tester) async {
    await show(tester, const RecentReadingList());
    expect(find.byTooltip('取消收藏'), findsOneWidget);
    expect(find.byIcon(Icons.favorite_border), findsNothing);
    await tester.tap(find.byIcon(Icons.favorite));
    await tester.pumpAndSettle();
    expect(find.byTooltip('取消收藏'), findsNothing);
    expect(find.text('第一本'), findsOneWidget);
    expect(find.textContaining('第3页'), findsNothing);
    expect(container.read(recentReadingListProvider)!.first.pageNumber, 2);
    expect(find.text('未收藏'), findsOneWidget);
    expect(client.comics.map((c) => c.id), [2]);

    await tester.tap(find.text('撤销'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('取消收藏'), findsOneWidget);
    expect(client.comics.map((c) => c.id), [1, 2]);
    expect(client.mutations, 2);
  });

  testWidgets('桌面作者书架可从封面左右拖动，松开不进入详情，箭头仍按整页定位', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1100, 760));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    client.authors[0] = const FavoriteAuthor(author: '测试作者', comicCount: 12);
    await show(tester, const FavoriteAuthorsList());
    final shelf = find.byKey(const PageStorageKey('shelf:测试作者'));
    final controller = tester.widget<ListView>(shelf).controller!;
    final origin = tester.getCenter(find.byType(ComicCard).at(2));
    final mouse = await tester.createGesture(kind: PointerDeviceKind.mouse);
    await mouse.addPointer(location: origin);
    addTearDown(mouse.removePointer);
    Future<void> drag(double dx) async {
      await mouse.down(origin);
      await mouse.moveBy(Offset(dx / 2, 0));
      await tester.pump();
      await mouse.moveBy(Offset(dx / 2, 0));
      await tester.pump(const Duration(milliseconds: 200));
      await mouse.up();
      await tester.pumpAndSettle();
      expect(Navigator.of(tester.element(shelf)).canPop(), isFalse);
    }

    await drag(-160);
    final offset = controller.offset;
    expect(offset, greaterThan(0));
    await drag(60);
    expect(controller.offset, inExclusiveRange(0, offset));
    await tester.tap(find.widgetWithIcon(IconButton, Icons.chevron_right));
    await tester.pumpAndSettle();
    expect(controller.offset, closeTo(tester.getSize(shelf).width + 20, .01));
    await tester.tap(find.widgetWithIcon(IconButton, Icons.chevron_left));
    await tester.pumpAndSettle();
    expect(controller.offset, 0);
    expect(client.mutations, 0);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('作者书架箭头与右边缘对齐，整屏滚动并处理不足一屏的末页', (tester) async {
    tester.view.physicalSize = const Size(1440, 760);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    client.authors[0] = const FavoriteAuthor(author: '测试作者', comicCount: 20);
    await show(tester, const FavoriteAuthorsList());
    final left = find.widgetWithIcon(IconButton, Icons.chevron_left);
    final right = find.widgetWithIcon(IconButton, Icons.chevron_right);
    final shelf = find.byKey(const PageStorageKey('shelf:测试作者'));
    final controller = tester.widget<ListView>(shelf).controller!;
    expect(
      tester.getRect(right).right,
      closeTo(tester.getRect(shelf).right, 1),
    );
    expect(tester.widget<IconButton>(left).onPressed, isNull);
    await tester.tap(right);
    await tester.pumpAndSettle();
    final pageWidth = tester.getSize(shelf).width + 20;
    expect(controller.offset, closeTo(pageWidth, 0.01));
    await tester.tap(right);
    await tester.pumpAndSettle();
    expect(controller.offset, closeTo(pageWidth * 2, 0.01));
    await tester.tap(right);
    await tester.pumpAndSettle();
    expect(
      controller.offset,
      closeTo(controller.position.maxScrollExtent, 0.01),
    );
    expect(tester.widget<IconButton>(right).onPressed, isNull);
    await tester.tap(left);
    await tester.pumpAndSettle();
    expect(controller.offset, closeTo(pageWidth * 2, 0.01));
    await tester.tap(left);
    await tester.pumpAndSettle();
    expect(controller.offset, closeTo(pageWidth, 0.01));
    await tester.tap(left);
    await tester.pumpAndSettle();
    expect(controller.offset, 0);
    expect(tester.takeException(), isNull);
  }, variant: TargetPlatformVariant.only(TargetPlatform.windows));

  testWidgets('作者收藏页直接取消最后一位作者', (tester) async {
    await show(tester, const FavoriteAuthorsList());
    await tester.tap(find.byTooltip('取消收藏作者'));
    await tester.pumpAndSettle();
    expect(find.text('暂无收藏作者'), findsOneWidget);
    expect(find.text('已取消收藏作者'), findsOneWidget);
    expect(client.mutations, 1);
    expect(tester.takeException(), isNull);
  });

  testWidgets('下拉刷新等待真实请求，失败提示且保留现有收藏', (tester) async {
    await show(tester, const FavoritesList());
    client.refresh = Completer<List<Comic>>();
    var completed = false;
    unawaited(
      tester
          .widget<RefreshIndicator>(find.byType(RefreshIndicator))
          .onRefresh()
          .then((_) {
            completed = true;
          }),
    );
    await tester.pump();
    expect(completed, isFalse);
    expect(find.byType(ComicCard), findsNWidgets(2));
    client.refresh!.completeError(Exception('网络失败'));
    await tester.pump();
    await tester.pumpAndSettle();
    expect(completed, isTrue);
    expect(find.text('刷新收藏失败'), findsOneWidget);
    expect(find.byType(ComicCard), findsNWidgets(2));
    expect(tester.takeException(), isNull);
  });

  testWidgets('取消已确认但后台刷新失败仍移除卡片', (tester) async {
    await show(tester, const FavoritesList());
    client.failRefresh = true;
    await tester.tap(find.byTooltip('取消收藏').first);
    await tester.pumpAndSettle();
    expect(find.text('第一本'), findsNothing);
    expect(find.text('第二本'), findsOneWidget);
    expect(find.byType(ComicCard), findsOneWidget);
    await tester.tap(find.byTooltip('取消收藏'));
    await tester.pumpAndSettle();
    expect(find.text('暂无收藏'), findsOneWidget);
    expect(find.text('加载失败'), findsNothing);
    expect(tester.takeException(), isNull);
  });
}
