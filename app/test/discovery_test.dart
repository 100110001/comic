import 'dart:convert';
import 'package:comic/models/comic.dart';
import 'package:comic/models/reading_progress_entry.dart';
import 'package:comic/providers/comics_providers.dart';
import 'package:comic/providers/personal_library.dart';
import 'package:comic/providers/reading_progress_provider.dart';
import 'package:comic/providers/server_provider.dart';
import 'package:comic/screens/discovery_screen.dart';
import 'package:comic/services/api_client.dart';
import 'package:comic/theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'helpers/progress_storage.dart';

void main() {
  testWidgets('跨页筛选同时应用标签、收藏夹、第一页进度、章节数和时间，作者页排除标题和前缀命中', (tester) async {
    SharedPreferences.setMockInitialValues({});
    const url = 'http://example.com';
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
              comic: Comic(id: 101, title: '甲作品101', serverUrl: url),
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
    final store = c.read(personalProvider(url).notifier);
    for (final kind in ['标签', '收藏夹']) {
      await store.group(kind, '特别$kind');
      await store.group(kind, '特别$kind', toggle: 101);
    }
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
    for (final label in [
      '阅读中',
      '特别标签',
      '特别收藏夹',
      '至少 5 章',
      '近 7 天',
      '至少 10 章',
      '清空筛选',
    ]) {
      final chip = find.text(label).first;
      await tester.ensureVisible(chip);
      await tester.tap(chip);
      await tester.pumpAndSettle();
      if (label == '清空筛选') {
        expect(find.text('101 部作品'), findsOneWidget);
      } else if (label == '至少 10 章') {
        expect(find.text('没有符合条件的作品'), findsOneWidget);
      } else {
        expect(find.text('1 部作品'), findsOneWidget);
        expect(find.text('甲作品101'), findsOneWidget);
      }
    }
    for (final kind in ['标签', '收藏夹']) {
      final selected = find.text('特别$kind');
      await tester.ensureVisible(selected);
      await tester.tap(selected);
      await tester.pumpAndSettle();
      expect(find.text('1 部作品'), findsOneWidget);
      await store.group(kind, '特别$kind', rename: '改名$kind');
      await tester.pumpAndSettle();
      expect(find.text('1 部作品'), findsOneWidget);
      expect(
        tester
            .widget<FilterChip>(find.widgetWithText(FilterChip, '改名$kind'))
            .selected,
        isTrue,
      );
      await store.group(kind, '改名$kind', delete: true);
      await tester.pumpAndSettle();
      expect(find.text('101 部作品'), findsOneWidget);
      await store.group(kind, '改名$kind');
      await tester.pumpAndSettle();
      expect(find.text('101 部作品'), findsOneWidget);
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
