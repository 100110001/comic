import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/comic.dart';
import '../providers/comics_providers.dart';
import '../providers/personal_library.dart';
import '../providers/reading_progress_provider.dart';
import '../providers/server_provider.dart';
import '../widgets/comic_grid.dart';
import 'detail_screen.dart';

// 本机分类不能用单页服务器结果计算总数。仅在主动打开筛选时分页收集元数据。
final _catalog = FutureProvider.autoDispose.family<List<Comic>, String?>((
  ref,
  author,
) async {
  final api = ref.watch(apiClientProvider);
  final books = <int, Comic>{};
  for (int page = 1; ref.mounted; page++) {
    final response = await api.getComics(
      pageOffset: page,
      pageSize: 100,
      author: author,
      updated: author == null,
    );
    for (final book in response.list) {
      if (author == null || book.author == author) books[book.id] = book;
    }
    if (response.list.isEmpty || page * 100 >= response.total) break;
  }
  return books.values.toList();
}, retry: (_, _) => null);

class DiscoveryScreen extends ConsumerStatefulWidget {
  const DiscoveryScreen({super.key, this.author});
  final String? author;
  @override
  ConsumerState<DiscoveryScreen> createState() => _DiscoveryState();
}

class _DiscoveryState extends ConsumerState<DiscoveryScreen> {
  ReadingState? status;
  String? shelf, tag;
  int days = 0, min = 0;
  @override
  Widget build(BuildContext context) {
    final author = widget.author;
    final source = ref.watch(serverSessionProvider);
    final data = ref.watch(personalProvider(source.url));
    final library = data.value ?? const PersonalLibrary();
    final catalog = ref.watch(_catalog(author));
    final started =
        ref
            .watch(currentRecentReadingWithLocalProvider)
            .value
            ?.map((e) => e.comic.id)
            .toSet() ??
        {};
    final authors = author == null
        ? null
        : ref.watch(currentFavoriteAuthorsProvider);
    final saved = authors?.value?.any((e) => e.author == author) ?? false;
    final shelves = library.groups('收藏夹'), tags = library.groups('标签');
    final since = DateTime.now().subtract(Duration(days: days));
    final books =
        catalog.value
            ?.where(
              (book) =>
                  (status == null ||
                      library.status(
                            book.id,
                            started: started.contains(book.id),
                          ) ==
                          status) &&
                  (shelf == null ||
                      (shelves[shelf]?.contains(book.id) ?? false)) &&
                  (tag == null || (tags[tag]?.contains(book.id) ?? false)) &&
                  book.chapterCount >= min &&
                  (days == 0 ||
                      (book.latestChapterAt?.isAfter(since) ?? false)),
            )
            .toList() ??
        [];
    Widget choices<T>(
      String label,
      Iterable<T> values,
      T? selected,
      String Function(T) name,
      void Function(T?) select,
    ) => Wrap(
      spacing: 6,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Text(label),
        for (final value in values)
          FilterChip(
            label: Text(name(value)),
            selected: selected == value,
            onSelected: (yes) => setState(() => select(yes ? value : null)),
          ),
      ],
    );
    return Scaffold(
      appBar: AppBar(
        title: Text(author ?? '筛选书库'),
        actions: [
          if (author != null)
            IconButton(
              icon: Icon(saved ? Icons.star : Icons.star_outline),
              tooltip: saved ? '取消收藏作者' : '收藏作者',
              onPressed:
                  authors?.value == null ||
                      ref.watch(favoriteMutationsProvider).authorBusy(author)
                  ? null
                  : () async {
                      try {
                        await ref
                            .read(favoriteMutationsProvider.notifier)
                            .setAuthorFavorite(
                              author: author,
                              favorited: !saved,
                            );
                      } catch (_) {
                        if (context.mounted) {
                          ScaffoldMessenger.of(context).showSnackBar(
                            const SnackBar(content: Text('更新作者收藏失败')),
                          );
                        }
                      }
                    },
            ),
          IconButton(
            icon: const Icon(Icons.refresh),
            tooltip: '刷新作品',
            onPressed: () => ref.invalidate(_catalog(author)),
          ),
        ],
      ),
      body: Column(
        children: [
          ConstrainedBox(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(context).height * .38,
            ),
            child: SingleChildScrollView(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  choices(
                    '状态',
                    ReadingState.values,
                    status,
                    (s) => s.label,
                    (v) => status = v,
                  ),
                  if (shelves.isNotEmpty)
                    choices(
                      '收藏夹',
                      shelves.keys,
                      shelf,
                      (s) => s,
                      (v) => shelf = v,
                    ),
                  if (tags.isNotEmpty)
                    choices('标签', tags.keys, tag, (s) => s, (v) => tag = v),
                  choices(
                    '章节数',
                    [5, 10, 30, 100],
                    min,
                    (n) => '至少 $n 章',
                    (v) => min = v ?? 0,
                  ),
                  choices(
                    '新增章节',
                    [7, 30, 90],
                    days,
                    (n) => '近 $n 天',
                    (v) => days = v ?? 0,
                  ),
                ],
              ),
            ),
          ),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceEvenly,
            children: [
              Text('${books.length} 部作品'),
              TextButton(
                onPressed: () => setState(() {
                  status = null;
                  tag = null;
                  shelf = null;
                  min = days = 0;
                }),
                child: const Text('清空筛选'),
              ),
            ],
          ),
          Expanded(
            child: catalog.hasError || data.hasError
                ? Center(
                    child: TextButton(
                      onPressed: () {
                        ref.invalidate(_catalog(author));
                        ref.invalidate(personalProvider(source.url));
                      },
                      child: const Text('加载失败，点击重试'),
                    ),
                  )
                : ComicGrid(
                    comics: books,
                    loading: catalog.isLoading,
                    emptyMessage: '没有符合条件的作品',
                    onTap: (comic) => Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => DetailScreen(comicId: comic.id),
                      ),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}
