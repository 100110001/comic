import 'dart:async';

import 'package:flutter/material.dart';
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
import '../utils/user_error.dart';
import '../widgets/comic_grid.dart';
import '../widgets/page_heading.dart';
import '../widgets/status_views.dart';
import 'detail_screen.dart';
import 'reader_screen.dart';
import 'search_screen.dart';
import 'discovery_screen.dart';
import '../services/downloads.dart';
import 'downloads_screen.dart';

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
  String get searchFailureMessage => '搜索失败';

  @override
  Future<void> loadNextPage() => submittedKeyword.isEmpty
      ? ref.read(randomLibraryProvider.notifier).loadMore()
      : super.loadNextPage();

  Future<void> _refresh() async {
    final generation = ref.read(serverSessionProvider).generation;
    try {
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
    final sortLabel = sort == LibrarySort.updated ? '最近更新' : '最近入库';
    final randomAsync = ref.watch(currentRandomLibraryProvider);
    final searchAsync = ref.watch(searchResults);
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

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: desktop ? 76 : 64,
        titleSpacing: inset,
        title: desktop
            ? Align(
                alignment: Alignment.centerRight,
                child: Container(
                  constraints: const BoxConstraints(maxWidth: 420),
                  decoration: BoxDecoration(
                    color: c.surface1,
                    borderRadius: BorderRadius.circular(kRadiusButton),
                    border: Border.all(color: c.border),
                  ),
                  child: TextField(
                    controller: searchController,
                    style: TextStyle(color: c.text1, fontSize: 16),
                    decoration: InputDecoration(
                      hintText: '搜索漫画、作者…',
                      hintStyle: TextStyle(color: c.text2),
                      filled: false,
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      isDense: true,
                      contentPadding: const EdgeInsets.symmetric(
                        vertical: AppSpacing.sm,
                      ),
                      prefixIcon: Icon(Icons.search, color: c.text2, size: 20),
                      suffixIcon: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          IconButton(
                            tooltip: '搜索历史',
                            icon: Icon(Icons.history, color: c.text2, size: 20),
                            onPressed: () => showSearchHistory(
                              context,
                              onSelected: chooseKeyword,
                            ),
                          ),
                          if (submittedKeyword.isNotEmpty)
                            IconButton(
                              tooltip: '清空搜索',
                              icon: Icon(Icons.close, color: c.text2, size: 18),
                              onPressed: () {
                                searchController.clear();
                                submitSearch('');
                              },
                            ),
                          IconButton(
                            tooltip: '搜索',
                            icon: Icon(
                              Icons.arrow_forward,
                              color: c.accent,
                              size: 20,
                            ),
                            onPressed: () =>
                                submitSearch(searchController.text),
                          ),
                        ],
                      ),
                    ),
                    onSubmitted: submitSearch,
                  ),
                ),
              )
            : const Text('漫画书库'),
        actions: [
          if (downloads != null)
            IconButton(
              tooltip: '离线章节',
              icon: const Icon(Icons.download_done_outlined),
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const DownloadsScreen()),
              ),
            ),
          IconButton(
            tooltip: '筛选书库',
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const DiscoveryScreen()),
            ),
            icon: const Icon(Icons.filter_list),
          ),
          if (!desktop)
            IconButton(
              icon: Icon(Icons.search, color: c.text2),
              tooltip: '搜索',
              onPressed: () => Navigator.push(
                context,
                MaterialPageRoute(builder: (_) => const SearchScreen()),
              ),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _refresh,
        child: Stack(
          children: [
            Column(
              children: [
                Padding(
                  padding: EdgeInsets.fromLTRB(
                    inset,
                    AppSpacing.md,
                    inset,
                    AppSpacing.md,
                  ),
                  child: PageHeading(
                    title: submittedKeyword.isEmpty
                        ? (isRecent ? sortLabel : '随便看看')
                        : '搜索结果',
                    subtitle: submittedKeyword.isEmpty
                        ? random == null
                              ? '发现下一本想读的漫画'
                              : '${random.total} 部漫画 · ${sort == LibrarySort.updated
                                    ? '最近新增章节的漫画排在前面'
                                    : isRecent
                                    ? '最新入库的漫画排在前面'
                                    : '发现下一本想读的故事'}'
                        : '“$submittedKeyword” · ${search?.total ?? 0} 部漫画',
                    action: Wrap(
                      spacing: AppSpacing.xs,
                      runSpacing: AppSpacing.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        if (submittedKeyword.isEmpty)
                          PopupMenuButton<LibrarySort>(
                            tooltip: '漫画排序',
                            initialValue: sort,
                            onSelected: (value) {
                              if (value == sort) return;
                              if (resultsScroll.hasClients) {
                                resultsScroll.jumpTo(0);
                              }
                              ref
                                  .read(librarySortProvider.notifier)
                                  .select(value);
                            },
                            itemBuilder: (_) => const [
                              PopupMenuItem(
                                value: LibrarySort.random,
                                child: Text('随机推荐'),
                              ),
                              PopupMenuItem(
                                value: LibrarySort.updated,
                                child: Text('最近更新'),
                              ),
                              PopupMenuItem(
                                value: LibrarySort.recent,
                                child: Text('最近入库'),
                              ),
                            ],
                            icon: textScaler.scale(16) > 22
                                ? const Icon(Icons.sort)
                                : null,
                            child: textScaler.scale(16) > 22
                                ? null
                                : Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: AppSpacing.sm,
                                      vertical: AppSpacing.sm,
                                    ),
                                    child: Row(
                                      mainAxisSize: MainAxisSize.min,
                                      children: [
                                        const Icon(Icons.sort, size: 18),
                                        const SizedBox(width: AppSpacing.xs),
                                        Text(isRecent ? sortLabel : '随机推荐'),
                                        const Icon(Icons.arrow_drop_down),
                                      ],
                                    ),
                                  ),
                          ),
                        OutlinedButton.icon(
                          onPressed: loading ? null : _refresh,
                          icon: Icon(
                            submittedKeyword.isEmpty && !isRecent
                                ? Icons.shuffle_rounded
                                : Icons.refresh,
                            size: 18,
                          ),
                          label: Text(
                            submittedKeyword.isEmpty && !isRecent
                                ? '换一批'
                                : '刷新结果',
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                Expanded(
                  child: hasError && comics.isEmpty
                      ? StatusView(
                          icon: Icons.cloud_off,
                          message: userMessageFor(
                            currentError,
                            fallback: '加载失败',
                          ),
                          actionLabel: '重试',
                          onAction: submittedKeyword.isEmpty
                              ? () => ref.invalidate(randomLibraryProvider)
                              : () => submitSearch(
                                  submittedKeyword,
                                  remember: false,
                                ),
                        )
                      : ComicGrid(
                          controller: resultsScroll,
                          comics: comics,
                          loading: loading,
                          bottomPadding: continueBottomPadding,
                          emptyMessage: submittedKeyword.isEmpty
                              ? '书库里还没有漫画'
                              : '没有找到相关漫画',
                          onColumnsChanged: (columns) => ref
                              .read(randomLibraryProvider.notifier)
                              .setPageSize(columns * 6),
                          onTap: (comic) {
                            final session = submittedKeyword.isEmpty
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
                      comic.title,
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
                      '${entry.chapterTitle} · 第${entry.pageNumber + 1}页',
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
