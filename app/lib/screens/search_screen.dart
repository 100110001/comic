import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/comic.dart';
import '../providers/comics_providers.dart';
import 'comic_search_state.dart';
import '../widgets/search_history_view.dart';
import '../theme.dart';
import '../utils/user_error.dart';
import '../widgets/comic_grid.dart';
import '../widgets/cover_favorite.dart';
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
    final mutations = ref.watch(favoriteMutationsProvider);
    void remove(Comic comic) => removeCoverFavorite(context, ref, comic.id);
    final state = searchAsync.value;
    final keyword = submittedKeyword;
    final comics = state?.comics ?? const <Comic>[];
    final hasError = searchAsync.hasError || state?.error != null;
    final loading = searchAsync.isLoading || (state?.isRefreshing ?? false);
    Future<void> refresh() => submitSearch(keyword, remember: false);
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
        ],
        title: TextField(
          controller: searchController,
          autofocus: true,
          textAlignVertical: TextAlignVertical.center,
          style: TextStyle(color: c.text1, fontSize: 16),
          decoration: InputDecoration(
            hintText: '搜索漫画、作者…',
            hintStyle: TextStyle(color: c.text2),
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            constraints: ControlSize.inputConstraints(context, 16),
            visualDensity: VisualDensity.standard,
            contentPadding: ControlSize.controlPadding,
            prefixIconConstraints: const BoxConstraints(
              minWidth: ControlSize.height,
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
          if (keyword.isNotEmpty)
            Padding(
              padding: EdgeInsets.symmetric(
                horizontal: ComicGrid.horizontalPadding(context),
                vertical: 20,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('搜索结果', style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: AppSpacing.xs),
                  Text(
                    '「$keyword」 · ${state?.total ?? 0} 本漫画',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          Expanded(
            child: keyword.isEmpty
                ? SearchHistoryView(onSelected: chooseKeyword)
                : RefreshIndicator(
                    onRefresh: refresh,
                    child: hasError && comics.isEmpty
                        ? StatusView(
                            icon: Icons.cloud_off,
                            message: userMessageFor(
                              searchAsync.error ?? state?.error,
                              fallback: '搜索失败',
                            ),
                            actionLabel: '重试',
                            onAction: refresh,
                          )
                        : loading && comics.isEmpty
                        ? const ComicGrid(comics: [], loading: true)
                        : comics.isEmpty
                        ? const EmptyListView(message: '没有找到相关漫画')
                        : ComicGrid(
                            controller: resultsScroll,
                            removingFavoriteIds: mutations.comics,
                            onRemoveFavorite: remove,
                            comics: comics,
                            loading: loading || (state?.isLoadingMore ?? false),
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
