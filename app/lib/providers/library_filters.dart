import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/comic.dart';
import 'comics_providers.dart';
import 'personal_library.dart';
import 'server_provider.dart';

class LibraryFilters {
  final ReadingState? status;
  final int days;
  const LibraryFilters({this.status, this.days = 0});
  bool get active => status != null || days > 0;
}

class FilterController extends Notifier<LibraryFilters> {
  @override
  LibraryFilters build() {
    ref.watch(serverSessionProvider);
    return const LibraryFilters();
  }

  void apply(LibraryFilters value) => state = value;
}

final libraryFiltersProvider =
    NotifierProvider<FilterController, LibraryFilters>(FilterController.new);

// 仅开启本机筛选时才收集多页。关键词由服务端匹配，随机排序在各页间共享种子。
typedef CatalogQuery = ({
  String keyword,
  String? author,
  LibrarySort? sort,
  int? seed,
});
final catalogProvider = AsyncNotifierProvider.autoDispose
    .family<ComicListNotifier, List<Comic>, CatalogQuery>(
      (q) => ComicListNotifier((ref) async {
        final api = ref.watch(apiClientProvider);
        final books = <int, Comic>{};
        for (var page = 1; ref.mounted; page++) {
          final response = await api.getComics(
            pageOffset: page,
            pageSize: 100,
            keyword: q.keyword,
            author: q.author,
            updated: q.sort == LibrarySort.updated,
            recent: q.sort == LibrarySort.recent,
            random: q.sort == LibrarySort.random,
            seed: q.seed,
          );
          for (final book in response.list) {
            if (q.author == null || book.author == q.author) {
              books[book.id] = book;
            }
          }
          if (response.list.isEmpty || page * 100 >= response.total) break;
        }
        return (list: books.values.toList(), total: books.length);
      }),
      retry: (_, _) => null,
    );

CatalogQuery filteredQuery(WidgetRef ref, String keyword) {
  final selected = ref.watch(librarySortProvider);
  final sort = keyword.isNotEmpty && selected == LibrarySort.random
      ? null
      : selected;
  final seed = sort == LibrarySort.random
      ? ref.watch(randomSeedProvider)
      : null;
  return (keyword: keyword, author: null, sort: sort, seed: seed);
}

AsyncValue<List<Comic>> filterBooks(
  WidgetRef ref,
  CatalogQuery query,
  LibraryFilters filters,
) {
  final catalog = ref.watch(catalogProvider(query)).unwrapPrevious();
  if (!filters.active) return catalog;
  final source = ref.watch(serverSessionProvider);
  final personal = ref.watch(personalProvider(source.url));
  if (filters.status != null && !personal.hasValue) {
    if (personal.hasError) {
      return AsyncError(personal.error!, personal.stackTrace!);
    }
    return const AsyncLoading();
  }
  final since = DateTime.now().subtract(Duration(days: filters.days));
  return catalog.whenData(
    (books) => books
        .where(
          (b) =>
              (filters.days == 0 ||
                  (b.latestChapterAt?.isAfter(since) ?? false)) &&
              (filters.status == null ||
                  personal.value!.status(b.id) == filters.status),
        )
        .toList(),
  );
}
