part of 'comics_providers.dart';

// ---- 搜索（关键字 + 分页） ----

class SearchState {
  final String keyword;
  final int pageOffset;
  final int total;
  final List<Comic> comics;
  final bool isLoadingMore;
  final bool isRefreshing;
  final Object? error;

  const SearchState({
    required this.keyword,
    required this.pageOffset,
    required this.total,
    required this.comics,
    this.isLoadingMore = false,
    this.isRefreshing = false,
    this.error,
  });

  SearchState copyWith({
    int? pageOffset,
    int? total,
    List<Comic>? comics,
    bool? isLoadingMore,
    bool? isRefreshing,
    Object? error,
    bool clearError = false,
  }) => SearchState(
    keyword: keyword,
    pageOffset: pageOffset ?? this.pageOffset,
    total: total ?? this.total,
    comics: comics ?? this.comics,
    isLoadingMore: isLoadingMore ?? this.isLoadingMore,
    isRefreshing: isRefreshing ?? this.isRefreshing,
    error: clearError ? null : error ?? this.error,
  );
}

class SearchNotifier extends AsyncNotifier<SearchState> {
  final _favoriteReads = _FavoriteReads();
  int _queryGeneration = 0;
  LibrarySort _sort = LibrarySort.random;

  @override
  SearchState build() {
    final queries = ref.read(_comicQueriesProvider);
    queries.searches.add(this);
    ref.onDispose(() => queries.searches.remove(this));
    ref.watch(apiClientProvider);
    _queryGeneration++;
    return const SearchState(keyword: '', pageOffset: 1, total: 0, comics: []);
  }

  bool _isCurrent(ApiClient client, int queryGeneration) =>
      ref.mounted &&
      _queryGeneration == queryGeneration &&
      ref.read(serverSessionProvider).generation == client.generation;

  Future<void> search(String keyword) async {
    final client = ref.read(apiClientProvider);
    final generation = ++_queryGeneration;
    final cached = state.value;
    final sort = ref.read(librarySortProvider);
    final sameSort = _sort == sort;
    _sort = sort;
    final previous = sameSort && cached?.keyword == keyword
        ? cached!.copyWith(isLoadingMore: false)
        : SearchState(
            keyword: keyword,
            pageOffset: 1,
            total: 0,
            comics: const [],
          );
    if (keyword.isEmpty) {
      state = AsyncData(previous);
      return;
    }
    state = AsyncData(previous.copyWith(isRefreshing: true, clearError: true));
    try {
      final r = await _favoriteReads.track(
        () => client.getComics(
          pageOffset: 1,
          pageSize: 30,
          keyword: keyword,
          recent: sort == LibrarySort.recent,
          updated: sort == LibrarySort.updated,
        ),
      );
      if (!_isCurrent(client, generation)) return;
      state = AsyncData(
        SearchState(
          keyword: keyword,
          pageOffset: 1,
          total: r.total,
          comics: r.list,
        ),
      );
    } catch (error) {
      if (!_isCurrent(client, generation)) return;
      state = AsyncData(
        state.requireValue.copyWith(isRefreshing: false, error: error),
      );
      rethrow;
    }
  }

  Future<void> loadMore() async {
    final s = state.value;
    if (s == null ||
        state.isLoading ||
        s.isRefreshing ||
        s.isLoadingMore ||
        s.keyword.isEmpty ||
        s.comics.length >= s.total) {
      return;
    }
    final client = ref.read(apiClientProvider);
    final generation = _queryGeneration;
    state = AsyncData(s.copyWith(isLoadingMore: true));
    try {
      final r = await _favoriteReads.track(
        () => client.getComics(
          pageOffset: s.pageOffset + 1,
          pageSize: 30,
          keyword: s.keyword,
          recent: _sort == LibrarySort.recent,
          updated: _sort == LibrarySort.updated,
        ),
      );
      if (!_isCurrent(client, generation)) return;
      final current = state.requireValue;
      state = AsyncData(
        current.copyWith(
          pageOffset: s.pageOffset + 1,
          total: r.total,
          comics: [...current.comics, ...r.list],
          isLoadingMore: false,
          clearError: true,
        ),
      );
    } catch (_) {
      if (!_isCurrent(client, generation)) return;
      state = AsyncData(state.requireValue.copyWith(isLoadingMore: false));
      rethrow;
    }
  }

  void updateFavorited(int comicId, bool favorited) {
    _favoriteReads.confirm(comicId, favorited);
    final s = state.value;
    if (s == null) return;
    state = state.whenData(
      (s) => s.copyWith(
        comics: s.comics
            .map((c) => c.id == comicId ? c.withFavorited(favorited) : c)
            .toList(),
      ),
    );
  }
}

// 每个页面独立持有搜索会话，嵌套作者搜索不会替换上层查询。
final searchSessionProvider = AsyncNotifierProvider.autoDispose
    .family<SearchNotifier, SearchState, Object>(
      (_) => SearchNotifier(),
      retry: (_, _) => null,
    );
