import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/comic.dart';
import 'comic_search_state.dart';
import '../widgets/search_history_view.dart';
import '../theme.dart';
import '../utils/user_error.dart';
import '../widgets/comic_grid.dart';
import '../widgets/status_views.dart';
import 'detail_screen.dart';

class SearchScreen extends ConsumerStatefulWidget {
  final String? initialKeyword;
  const SearchScreen({super.key, this.initialKeyword});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen>
    with ComicSearchState<SearchScreen> {
  @override
  void initState() {
    super.initState();
    initializeSearch(widget.initialKeyword);
  }

  @override
  Widget build(BuildContext context) {
    final searchAsync = ref.watch(searchResults);
    final state = searchAsync.value;
    final comics = state?.comics ?? const <Comic>[];
    final keyword = state?.keyword ?? '';
    final hasError = searchAsync.hasError || state?.error != null;
    final loading =
        (searchAsync.isLoading || (state?.isRefreshing ?? false)) &&
        comics.isEmpty;
    final c = context.appColors;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 8,
        actions: [
          IconButton(
            tooltip: '清空搜索',
            icon: const Icon(Icons.close),
            onPressed: () {
              searchController.clear();
              submitSearch('', remember: false);
            },
          ),
          IconButton(
            tooltip: '搜索历史',
            icon: const Icon(Icons.history),
            onPressed: () =>
                showSearchHistory(context, onSelected: chooseKeyword),
          ),
        ],
        title: TextField(
          controller: searchController,
          autofocus: true,
          style: TextStyle(color: c.text1, fontSize: 16),
          decoration: InputDecoration(
            hintText: '搜索漫画、作者…',
            hintStyle: TextStyle(color: c.text2),
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.xs,
              vertical: AppSpacing.sm,
            ),
            isDense: true,
            prefixIcon: Icon(Icons.search, color: c.text2, size: 20),
          ),
          onSubmitted: submitSearch,
        ),
      ),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: EdgeInsets.fromLTRB(
              MediaQuery.sizeOf(context).width < 600 ? 16 : 28,
              20,
              MediaQuery.sizeOf(context).width < 600 ? 16 : 28,
              20,
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  submittedKeyword.isEmpty ? '搜索' : '搜索结果',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: AppSpacing.xs),
                Text(
                  submittedKeyword.isEmpty
                      ? '找到下一本想读的漫画'
                      : '「$keyword」 · ${state?.total ?? 0} 本漫画',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
              ],
            ),
          ),
          Expanded(
            child: submittedKeyword.isEmpty
                ? SearchHistoryView(onSelected: chooseKeyword)
                : RefreshIndicator(
                    onRefresh: () => submitSearch(keyword, remember: false),
                    child: hasError && comics.isEmpty
                        ? StatusView(
                            icon: Icons.cloud_off,
                            message: userMessageFor(
                              searchAsync.error ?? state?.error,
                              fallback: '搜索失败',
                            ),
                            actionLabel: '重试',
                            onAction: () =>
                                submitSearch(keyword, remember: false),
                          )
                        : loading
                        ? const ComicGrid(comics: [], loading: true)
                        : comics.isEmpty
                        ? const EmptyListView(message: '没有找到相关漫画')
                        : ComicGrid(
                            controller: resultsScroll,
                            comics: comics,
                            loading:
                                searchAsync.isLoading ||
                                (state?.isRefreshing ?? false) ||
                                (state?.isLoadingMore ?? false),
                            onTap: (comic) => Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => DetailScreen(comicId: comic.id),
                              ),
                            ),
                          ),
                  ),
          ),
        ],
      ),
    );
  }
}
