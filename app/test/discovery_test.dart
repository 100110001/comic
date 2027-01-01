import 'dart:convert';

import 'package:comic/models/comic.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/library_filters.dart';
import 'package:comic/providers/reading_progress_provider.dart';
import 'package:comic/providers/server_provider.dart';
import 'package:comic/screens/discovery_screen.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/theme.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'helpers/progress_storage.dart';

void main() {
  for (final width in [320.0, 1280.0]) {
    testWidgets('筛选面板在 $width 宽度与大字号下固定操作栏并独立滚动', (tester) async {
      tester.view.physicalSize = Size(width, 520);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      await tester.pumpWidget(
        ProviderScope(
          child: MaterialApp(
            theme: buildAppTheme(Brightness.dark),
            builder: (context, child) => MediaQuery(
              data: MediaQuery.of(context)
                  .copyWith(textScaler: TextScaler.linear(1.6)),
              child: child!,
            ),
            home: Scaffold(
              body: Consumer(
                builder: (context, ref, _) => TextButton(
                  onPressed: () => showLibraryFilters(context, ref),
                  child: const Text('打开'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('打开'));
      await tester.pumpAndSettle();
      expect(find.text('最少话数'), findsNothing);
      expect(find.byType(Divider), findsNWidgets(2));
      final apply = find.text('应用筛选').hitTestable();
      final clear = find.text('清空筛选').hitTestable();
      final bottom = tester.getCenter(apply);
      final before = tester.getCenter(clear);
      expect(bottom.dy, greaterThan(450));
      final last = find.text('90 天');
      await tester.ensureVisible(last);
      await tester.pumpAndSettle();
      expect(tester.getCenter(apply), bottom);
      expect(tester.getCenter(clear), before);
      await tester.tap(last);
      await tester.tap(apply);
      await tester.pumpAndSettle();
      final c = ProviderScope.containerOf(tester.element(find.text('打开')));
      expect(c.read(libraryFiltersProvider).days, 90);
      expect(tester.takeException(), isNull);
    }, variant: TargetPlatformVariant.only(TargetPlatform.windows));
  }
  testWidgets('跨页按已读标记和更新范围筛选，有进度仍可未读，作者页精确匹配', (tester) async {
    const url = 'http://example.com';
    SharedPreferences.setMockInitialValues({
      'comic.personal.v1:$url': '{"book:101":{"state":"done"}}',
    });
    final requests = <Map<String, String>>[];
    final api = ApiClient(
      baseUrl: url,
      generation: 0,
      client: MockClient((request) async {
        final query = request.url.queryParameters;
        requests.add(query);
        final second = query['pageOffset'] == '2';
        return http.Response.bytes(
          utf8.encode(
            jsonEncode({
              'code': 0,
              'total': 101,
              'data': [
                for (var i = second ? 101 : 1; i <= (second ? 101 : 100); i++)
                  {
                    'id': i,
                    'title': '甲作品$i',
                    'author': i == 101
                        ? '甲'
                        : i == 1
                        ? null
                        : '甲乙',
                    'chapterCount': i == 101 ? 7 : 2,
                    'latestChapterAt': DateTime.now().toUtc().toIso8601String(),
                  },
              ],
            }),
          ),
          200,
          headers: {'content-type': 'application/json; charset=utf-8'},
        );
      }),
    );
    final c = ProviderContainer(
      overrides: [
        serverSessionProvider.overrideWith(
          () => ServerSessionNotifier(initialUrl: url),
        ),
        apiClientProvider.overrideWithValue(api),
        favoriteAuthorsProvider.overrideWithBuild((ref, notifier) async => []),
        recentReadingProvider.overrideWith(
          (ref) async => const [
            ReadingProgressEntry(
              comic: Comic(id: 1, title: '甲作品1', serverUrl: url),
              chapterId: 1,
              chapterTitle: '一',
              pageNumber: 0,
            ),
          ],
        ),
        progressStorageProvider.overrideWithValue(MemoryProgressStorage()),
      ],
    );
    addTearDown(c.dispose);
    Future<void> open(String? author) async {
      await tester.pumpWidget(
        UncontrolledProviderScope(
          container: c,
          child: MaterialApp(
            theme: buildAppTheme(Brightness.light),
            home: DiscoveryScreen(key: ValueKey(author), author: author),
          ),
        ),
      );
      await tester.pumpAndSettle();
    }

    await open(null);
    expect(find.text('101 部作品'), findsOneWidget);
    expect(requests.map((q) => q['pageOffset']), ['1', '2']);
    expect(requests.first['sort'], 'updated');
    expect(find.text('阅读中'), findsNothing);
    for (final label in ['已读', '7 天', '未读', '清空筛选']) {
      final chip = find.text(label).first;
      await tester.ensureVisible(chip);
      await tester.tap(chip);
      await tester.pumpAndSettle();
      if (label == '清空筛选') {
        expect(find.text('101 部作品'), findsOneWidget);
      } else if (label == '未读') {
        expect(find.text('100 部作品'), findsOneWidget);
        expect(find.text('甲作品1'), findsOneWidget);
      } else {
        expect(find.text('1 部作品'), findsOneWidget);
        expect(find.text('甲作品101'), findsOneWidget);
      }
    }
    await open('甲');
    expect(requests.last['author'], '甲');
    expect(find.text('1 部作品'), findsOneWidget);
    expect(find.text('甲作品101'), findsOneWidget);
    await open('乙');
    expect(find.text('没有符合条件的作品'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
  });
}
