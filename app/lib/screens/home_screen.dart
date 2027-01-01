import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../widgets/display_network_image.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/comic.dart';
import '../models/reading_progress_entry.dart';
import '../platform.dart';
import '../providers/comics_providers.dart';
import '../providers/reading_progress_provider.dart';
import 'comic_search_state.dart';
import '../providers/server_provider.dart';
import '../widgets/search_history_view.dart';
import '../theme.dart';
import '../utils/display_title.dart';
import '../utils/user_error.dart';
import '../widgets/comic_grid.dart';
import '../widgets/cover_favorite.dart';
import '../widgets/page_heading.dart';
import '../widgets/status_views.dart';
import 'detail_screen.dart';
import 'reader_screen.dart';
import 'search_screen.dart';
import 'discovery_screen.dart';
import '../providers/library_filters.dart';

class HomeScreen extends ConsumerStatefulWidget {
  const HomeScreen({super.key});

  @override
  ConsumerState<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends ConsumerState<HomeScreen>
    with ComicSearchState<HomeScreen> {
  Timer? _continueTimer;
  (int, int, int)? _continuePosition;
  bool _continueVisible = false;

  @override
  void initState() {
    super.initState();
    ref.listenManual(currentRecentReadingWithLocalProvider, (_, next) {
      final entries = next.value;
      final entry = entries != null && entries.isNotEmpty
          ? entries.first
          : null;
      final position = entry == null
          ? null
          : (entry.comic.id, entry.chapterId, entry.pageNumber);
      if (position == _continuePosition) return;
      _continueTimer?.cancel();
      setState(() {
        _continuePosition = position;
        _continueVisible = position != null;
      });
      if (_continueVisible) {
        _continueTimer = Timer(const Duration(seconds: 5), () {
          if (mounted) setState(() => _continueVisible = false);
        });
      }
    }, fireImmediately: true);
  }

  @override
  void dispose() {
    _continueTimer?.cancel();
    super.dispose();
  }

  @override
  bool get usesLibraryFilters => true;

  @override
  String get searchFailureMessage => '搜索失败';

  @override
  Future<void> loadNextPage() => ref.read(libraryFiltersProvider).active
      ? Future.value()
      : submittedKeyword.isEmpty
      ? ref.read(randomLibraryProvider.notifier).loadMore()
      : super.loadNextPage();

  Future<void> _refresh() async {
    final generation = ref.read(serverSessionProvider).generation;
    try {
      if (ref.read(libraryFiltersProvider).active) {
        await refreshFiltered();
        return;
      }
      if (submittedKeyword.isEmpty) {
        await ref.read(randomLibraryProvider.notifier).reshuffle();
      } else {
        await ref.read(searchResults.notifier).search(submittedKeyword);
      }
      if (!mounted ||
          ref.read(serverSessionProvider).generation != generation) {
        return;
      }
      ref.invalidate(recentReadingProvider);
    } catch (error) {
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        showRequestError(error, '刷新失败');
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final desktop = isDesktopAt(MediaQuery.of(context).size.width);
    final inset = ComicGrid.horizontalPadding(context);
    ref.listen(libraryNavigationProvider, (_, _) {
      searchController.clear();
      if (submittedKeyword.isNotEmpty) submitSearch('');
    });
    final sort = ref.watch(librarySortProvider);
    final isRecent = sort != LibrarySort.random;
    final randomAsync = ref.watch(currentRandomLibraryProvider);
    final searchAsync = ref.watch(searchResults);
    final mutations = ref.watch(favoriteMutationsProvider);
    void remove(Comic comic) => removeCoverFavorite(context, ref, comic.id);
    final recentAsync = ref.watch(currentRecentReadingWithLocalProvider);

    final random = randomAsync.value?.sort == sort ? randomAsync.value : null;
    final search = searchAsync.value;
    final recent = recentAsync.value;
    final recentEntry = (recent != null && recent.isNotEmpty)
        ? recent.first
        : null;
    final textScaler = MediaQuery.textScalerOf(context);
    final showContinue = _continueVisible && recentEntry != null;
    final continueBottomPadding = !showContinue
        ? 0.0
        : (textScaler.scale(14) * 3 + textScaler.scale(16) * 1.5 + 46)
              .clamp(112.0, double.infinity)
              .toDouble();

    final comics = submittedKeyword.isEmpty
        ? (random?.comics ?? const <Comic>[])
        : (search?.comics ?? const <Comic>[]);
    final hasError = submittedKeyword.isEmpty
        ? randomAsync.hasError || random?.error != null
        : searchAsync.hasError || search?.error != null;
    final currentError = submittedKeyword.isEmpty
        ? randomAsync.error ?? random?.error
        : searchAsync.error ?? search?.error;
    final loading = submittedKeyword.isEmpty
        ? randomAsync.isLoading ||
              (random?.isLoadingMore ?? false) ||
              (random?.isRefreshing ?? false)
        : searchAsync.isLoading ||
              (search?.isLoadingMore ?? false) ||
              (search?.isRefreshing ?? false);
    final c = context.appColors;
    final filters = ref.watch(libraryFiltersProvider);
    final filtered = filters.active
        ? filterBooks(ref, filteredQuery(ref, submittedKeyword), filters)
        : null;
    final visible = filtered == null
        ? comics
        : filtered.value ?? const <Comic>[];
    final busy = filtered?.isLoading ?? loading;
    final narrowSearch =
        !desktop &&
        (submittedKeyword.isNotEmpty || searchController.text.isNotEmpty);
    final tools = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (!desktop && !narrowSearch)
          IconButton(
            tooltip: '搜索',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const SearchScreen()),
            ),
            icon: const Icon(Icons.search),
          ),
        if (desktop)
          IconButton(
            tooltip: submittedKeyword.isEmpty && !isRecent ? '换一批' : '刷新结果',
            onPressed: busy ? null : _refresh,
            icon: const Icon(Icons.refresh),
          ),
        if ((filters.active || isRecent) && !narrowSearch)
          IconButton(
            tooltip: '清空筛选',
            onPressed: clearFilters,
            icon: const Icon(Icons.filter_alt_off_outlined),
          ),
        if (!narrowSearch)
          IconButton(
            tooltip: '排序和筛选',
            onPressed: () => showLibraryFilters(context, ref),
            icon: Icon(filters.active ? Icons.filter_alt : Icons.filter_list),
          ),
      ],
    );
    final searchBox = ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 420),
      child: TextField(
        controller: searchController,
        textAlignVertical: TextAlignVertical.center,
        style: TextStyle(color: c.text1, fontSize: 16),
        decoration: InputDecoration(
          hintText: '搜索漫画、作者…',
          hintStyle: TextStyle(color: c.text2),
          visualDensity: VisualDensity.standard,
          constraints: ControlSize.inputConstraints(context, 16),
          isDense: true,
          contentPadding: ControlSize.controlPadding,
          prefixIconConstraints: const BoxConstraints(
            minWidth: ControlSize.height,
          ),
          suffixIconConstraints: const BoxConstraints(),
          prefixIcon: Icon(Icons.search, color: c.text2, size: 20),
          suffixIcon: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (desktop)
                IconButton(
                  tooltip: '搜索历史',
                  icon: Icon(Icons.history, color: c.text2),
                  onPressed: () =>
                      showSearchHistory(context, onSelected: chooseKeyword),
                ),
              if (submittedKeyword.isNotEmpty || narrowSearch)
                IconButton(
                  tooltip: '清空搜索',
                  icon: Icon(Icons.close, color: c.text2),
                  onPressed: () {
                    searchController.clear();
                    submitSearch('');
                  },
                ),
              IconButton(
                tooltip: '搜索',
                icon: Icon(Icons.arrow_forward, color: c.accent),
                onPressed: () => submitSearch(searchController.text),
              ),
            ],
          ),
        ),
        onSubmitted: submitSearch,
      ),
    );
    final count = filtered == null ? search?.total : visible.length;
    final searchHeading = submittedKeyword.isEmpty
        ? null
        : PageHeading(
            title: '搜索结果',
            subtitle: count == null ? '' : '“$submittedKeyword” · $count 部漫画',
          );

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _refresh,
          child: Stack(
            children: [
              Column(
                children: [
                  Padding(
                    padding: EdgeInsets.fromLTRB(inset, inset, inset, 8),
                    child: LayoutBuilder(
                      builder: (context, box) {
                        if (narrowSearch) {
                          return Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [searchBox, ?searchHeading],
                          );
                        }
                        if (!desktop) {
                          return Align(
                            alignment: Alignment.centerRight,
                            child: tools,
                          );
                        }
                        const actionsWidth = 120.0;
                        final wrap =
                            textScaler.scale(16) > 20 ||
                            box.maxWidth <
                                (searchHeading == null
                                    ? actionsWidth + 240
                                    : 674);
                        final bar = Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            if (searchHeading != null)
                              Expanded(child: searchHeading),
                            if (!wrap && searchHeading == null)
                              Flexible(child: searchBox)
                            else if (!wrap)
                              SizedBox(
                                width: (box.maxWidth - 340).clamp(0.0, 420.0),
                                child: searchBox,
                              ),
                            SizedBox(
                              width: actionsWidth,
                              child: Align(
                                alignment: Alignment.centerRight,
                                child: tools,
                              ),
                            ),
                          ],
                        );
                        if (!wrap) return bar;
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            bar,
                            const SizedBox(height: AppSpacing.xs),
                            searchBox,
                          ],
                        );
                      },
                    ),
                  ),
                  Expanded(
                    child: (filtered?.hasError ?? hasError) && visible.isEmpty
                        ? StatusView(
                            icon: Icons.cloud_off,
                            message: userMessageFor(
                              filtered?.error ?? currentError,
                              fallback: '加载失败',
                            ),
                            actionLabel: '重试',
                            onAction: filters.active
                                ? _refresh
                                : submittedKeyword.isEmpty
                                ? () => ref.invalidate(randomLibraryProvider)
                                : () => submitSearch(
                                    submittedKeyword,
                                    remember: false,
                                  ),
                          )
                        : ComicGrid(
                            controller: resultsScroll,
                            removingFavoriteIds: mutations.comics,
                            onRemoveFavorite: remove,
                            comics: visible,
                            loading: busy,
                            bottomPadding: continueBottomPadding,
                            emptyMessage: filters.active
                                ? '没有符合条件的漫画'
                                : submittedKeyword.isEmpty
                                ? '书库里还没有漫画'
                                : '没有找到相关漫画',
                            onColumnsChanged: (columns) => ref
                                .read(randomLibraryProvider.notifier)
                                .setPageSize(columns * 6),
                            onTap: (comic) {
                              final session =
                                  submittedKeyword.isEmpty && !filters.active
                                  ? ref
                                        .read(randomLibraryProvider.notifier)
                                        .readingSession()
                                  : null;
                              Navigator.push(
                                context,
                                MaterialPageRoute(
                                  builder: (_) => DetailScreen(
                                    comicId: comic.id,
                                    readingSession: session,
                                  ),
                                ),
                              );
                            },
                          ),
                  ),
                ],
              ),
              if (showContinue)
                Positioned(
                  left: 16,
                  right: 16,
                  bottom: 16,
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 520),
                      child: _FloatingContinueBar(
                        entry: recentEntry,
                        onReturn: () {
                          if (mounted) ref.invalidate(recentReadingProvider);
                        },
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FloatingContinueBar extends StatelessWidget {
  final ReadingProgressEntry entry;
  final VoidCallback onReturn;
  const _FloatingContinueBar({required this.entry, required this.onReturn});

  @override
  Widget build(BuildContext context) {
    final comic = entry.comic;
    final c = context.appColors;
    return Material(
      color: c.surface1,
      elevation: 4,
      clipBehavior: Clip.antiAlias,
      shadowColor: Colors.black.withValues(alpha: 0.18),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusFloat),
      ),
      child: InkWell(
        onTap: () async {
          await Navigator.push(
            context,
            MaterialPageRoute(
              builder: (_) => ReaderScreen(
                comicId: comic.id,
                chapterId: entry.chapterId,
                title: entry.chapterTitle,
                initialPage: entry.pageNumber,
                initialImageId: entry.imageId,
                initialRevision: entry.baseRevision,
              ),
            ),
          );
          onReturn();
        },
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.sm,
            AppSpacing.sm,
            AppSpacing.md,
            AppSpacing.sm,
          ),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(kRadiusThumb),
                child: SizedBox(
                  width: 44,
                  height: 60,
                  child: comic.coverUrl != null
                      ? DisplayNetworkImage(
                          comic.coverUrl!,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => _placeholder(context),
                        )
                      : _placeholder(context),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '继续阅读',
                      style: TextStyle(color: c.accent, fontSize: 14),
                    ),
                    const SizedBox(height: AppSpacing.xxs),
                    Text(
                      displayTitle(comic.title),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: c.text1,
                        fontSize: 16,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: AppSpacing.xxs),
                    Text(
                      '${displayTitle(entry.chapterTitle)} · 第${entry.pageNumber + 1}页',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(color: c.text2, fontSize: 14),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              Icon(Icons.play_circle_fill, color: c.accent, size: 36),
            ],
          ),
        ),
      ),
    );
  }

  Widget _placeholder(BuildContext context) {
    final c = context.appColors;
    return Container(
      color: c.surface2,
      child: Icon(Icons.image_not_supported, color: c.text2),
    );
  }
}
