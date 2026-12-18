import 'package:flutter/material.dart';
import 'display_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models/comic.dart';
import '../models/favorite_author.dart';
import '../models/reading_progress_entry.dart';
import '../providers/comics_providers.dart';
import '../providers/reading_progress_provider.dart';
import '../providers/server_provider.dart';
import '../screens/detail_screen.dart';
import '../screens/discovery_screen.dart';
import '../providers/personal_library.dart';
import '../theme.dart';
import '../utils/user_error.dart';
import 'status_views.dart';
import 'comic_grid.dart';
import 'loading_placeholders.dart';

Future<void> _runCollectionAction(
  BuildContext context,
  WidgetRef ref,
  Future<void> Function() action, {
  required String failure,
  String? success,
}) async {
  final generation = ref.read(serverSessionProvider).generation;
  try {
    await action();
    if (success != null &&
        context.mounted &&
        ref.read(serverSessionProvider).generation == generation) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(success)));
    }
  } catch (error) {
    if (context.mounted &&
        ref.read(serverSessionProvider).generation == generation) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(userMessageFor(error, fallback: failure))),
      );
    }
  }
}

class RecentReadingList extends ConsumerStatefulWidget {
  const RecentReadingList({super.key});

  @override
  ConsumerState<RecentReadingList> createState() => _RecentReadingListState();
}

class _RecentReadingListState extends ConsumerState<RecentReadingList> {
  @override
  Widget build(BuildContext context) {
    final async = ref.watch(currentRecentReadingWithLocalProvider);
    final items = async.value ?? const <ReadingProgressEntry>[];
    final loading = async.isLoading && !async.hasValue;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 960),
        child: RefreshIndicator(
          onRefresh: () => _runCollectionAction(context, ref, () async {
            ref.invalidate(recentReadingProvider);
            await ref.read(recentReadingProvider.future);
          }, failure: '刷新最近阅读失败'),
          child: loading
              ? const ReadingListSkeleton()
              : async.hasError && !async.hasValue
              ? StatusView(
                  icon: Icons.cloud_off,
                  message: userMessageFor(async.error, fallback: '加载失败'),
                  actionLabel: '重试',
                  onAction: () => ref.invalidate(recentReadingProvider),
                )
              : items.isEmpty
              ? const EmptyListView(message: '暂无最近阅读')
              : ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.md,
                    AppSpacing.xs,
                    AppSpacing.md,
                    AppSpacing.lg,
                  ),
                  itemCount: items.length + 1,
                  separatorBuilder: (_, _) =>
                      const SizedBox(height: AppSpacing.sm),
                  itemBuilder: (ctx, i) {
                    if (i == 0) {
                      return _CollectionHeading(
                        title: '最近读过',
                        count: '${items.length} 本',
                        note: '最近阅读优先',
                      );
                    }
                    final e = items[i - 1];
                    return _EntryTile(
                      coverUrl: e.comic.coverUrl,
                      title: e.comic.title,
                      author: e.comic.author,
                      subtitle: '${e.chapterTitle} · 第${e.pageNumber + 1}页',
                      onTap: () => Navigator.push(
                        ctx,
                        MaterialPageRoute(
                          builder: (_) => DetailScreen(comicId: e.comic.id),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

class FavoritesList extends ConsumerStatefulWidget {
  const FavoritesList({super.key});

  @override
  ConsumerState<FavoritesList> createState() => _FavoritesListState();
}

class _FavoritesListState extends ConsumerState<FavoritesList> {
  @override
  Widget build(BuildContext context) {
    final async = ref.watch(currentFavoritesProvider);
    final mutations = ref.watch(favoriteMutationsProvider);
    final items = async.value ?? const <Comic>[];
    final url = ref.watch(serverSessionProvider).url;
    final library = ref.watch(personalProvider(url)).value;
    if (library != null &&
        items.any((c) => library.book(c.id)['seen'] == null)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && ref.read(serverSessionProvider).url == url) {
          ref
              .read(personalProvider(url).notifier)
              .observe({for (final c in items) c.id: c.chapterCount})
              .catchError((_) {});
        }
      });
    }
    final inset = ComicGrid.horizontalPadding(context);
    final loading = async.isLoading && !async.hasValue;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 960),
        child: RefreshIndicator(
          onRefresh: () => _runCollectionAction(context, ref, () async {
            ref.invalidate(favoritesProvider);
            await ref.read(favoritesProvider.future);
          }, failure: '刷新收藏失败'),
          child: loading
              ? const ComicGrid(comics: [], loading: true)
              : async.hasError && !async.hasValue
              ? StatusView(
                  icon: Icons.cloud_off,
                  message: userMessageFor(async.error, fallback: '加载失败'),
                  actionLabel: '重试',
                  onAction: () => ref.invalidate(favoritesProvider),
                )
              : items.isEmpty
              ? const EmptyListView(message: '暂无收藏')
              : Column(
                  children: [
                    Padding(
                      padding: EdgeInsets.fromLTRB(
                        inset,
                        AppSpacing.xs,
                        inset,
                        AppSpacing.lg,
                      ),
                      child: _CollectionHeading(
                        title: '收藏的漫画',
                        count: '${items.length} 本',
                        note: '按收藏时间',
                      ),
                    ),
                    Expanded(
                      child: ComicGrid(
                        comics: items
                            .map((comic) => comic.withFavorited(true))
                            .toList(),
                        loading: false,
                        removingFavoriteIds: {
                          for (final comic in items)
                            if (mutations.comicBusy(comic.id)) comic.id,
                        },
                        onRemoveFavorite: (comic) => _runCollectionAction(
                          context,
                          ref,
                          () => ref
                              .read(favoriteMutationsProvider.notifier)
                              .setComicFavorite(
                                comicId: comic.id,
                                favorited: false,
                              ),
                          failure: '取消收藏失败',
                          success: '已取消收藏',
                        ),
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
        ),
      ),
    );
  }
}

class FavoriteAuthorsList extends ConsumerStatefulWidget {
  const FavoriteAuthorsList({super.key});

  @override
  ConsumerState<FavoriteAuthorsList> createState() =>
      _FavoriteAuthorsListState();
}

class _FavoriteAuthorsListState extends ConsumerState<FavoriteAuthorsList> {
  @override
  Widget build(BuildContext context) {
    final async = ref.watch(currentFavoriteAuthorsProvider);
    final mutations = ref.watch(favoriteMutationsProvider);
    final feedbackContext = context;
    final items = async.value ?? const <FavoriteAuthor>[];
    final loading = async.isLoading && !async.hasValue;

    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 960),
        child: RefreshIndicator(
          onRefresh: () => _runCollectionAction(context, ref, () async {
            ref.invalidate(favoriteAuthorsProvider);
            await ref.read(favoriteAuthorsProvider.future);
          }, failure: '刷新收藏作者失败'),
          child: loading
              ? const ReadingListSkeleton()
              : async.hasError && !async.hasValue
              ? StatusView(
                  icon: Icons.cloud_off,
                  message: userMessageFor(async.error, fallback: '加载失败'),
                  actionLabel: '重试',
                  onAction: () => ref.invalidate(favoriteAuthorsProvider),
                )
              : items.isEmpty
              ? const EmptyListView(message: '暂无收藏作者')
              : LayoutBuilder(
                  builder: (context, constraints) {
                    final columns =
                        constraints.maxWidth >= 640 &&
                            MediaQuery.textScalerOf(context).scale(16) <= 20
                        ? 2
                        : 1;
                    final rows = (items.length / columns).ceil();
                    return ListView.separated(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.fromLTRB(
                        AppSpacing.md,
                        AppSpacing.xs,
                        AppSpacing.md,
                        AppSpacing.lg,
                      ),
                      itemCount: rows + 1,
                      separatorBuilder: (_, _) =>
                          const SizedBox(height: AppSpacing.md),
                      itemBuilder: (context, row) {
                        if (row == 0) {
                          return _CollectionHeading(
                            title: '关注的创作者',
                            count: '${items.length} 位',
                            note: '按收藏时间',
                          );
                        }
                        final start = (row - 1) * columns;
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            for (var col = 0; col < columns; col++) ...[
                              if (col > 0) const SizedBox(width: AppSpacing.md),
                              Expanded(
                                child: start + col < items.length
                                    ? _AuthorCard(
                                        key: ValueKey(
                                          items[start + col].author,
                                        ),
                                        author: items[start + col],
                                        removing: mutations.authorBusy(
                                          items[start + col].author,
                                        ),
                                        onRemove: () => _runCollectionAction(
                                          feedbackContext,
                                          ref,
                                          () => ref
                                              .read(
                                                favoriteMutationsProvider
                                                    .notifier,
                                              )
                                              .setAuthorFavorite(
                                                author:
                                                    items[start + col].author,
                                                favorited: false,
                                              ),
                                          failure: '取消收藏作者失败',
                                          success: '已取消收藏作者',
                                        ),
                                      )
                                    : const SizedBox.shrink(),
                              ),
                            ],
                          ],
                        );
                      },
                    );
                  },
                ),
        ),
      ),
    );
  }
}

class _EntryTile extends StatelessWidget {
  final String? coverUrl;
  final String title;
  final String? author;
  final String subtitle;
  final VoidCallback onTap;

  const _EntryTile({
    required this.coverUrl,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.author,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return Material(
      color: c.surface1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusCard),
        side: BorderSide(color: c.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md),
          child: Row(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(kRadiusThumb),
                child: SizedBox(
                  width: 76,
                  height: 76 * 4 / 3,
                  child: coverUrl != null
                      ? DisplayNetworkImage(
                          coverUrl!,
                          fit: BoxFit.cover,
                          errorBuilder: (_, _, _) => _placeholder(context),
                        )
                      : _placeholder(context),
                ),
              ),
              const SizedBox(width: AppSpacing.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        color: c.text1,
                        fontSize: 17,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    if (author != null) ...[
                      const SizedBox(height: AppSpacing.xxs),
                      Text(
                        author!,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: c.text2, fontSize: 14),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.xxs),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: AppSpacing.xxs,
                      ),
                      decoration: BoxDecoration(
                        color: c.accent.withValues(alpha: 0.10),
                        borderRadius: BorderRadius.circular(kRadiusSmall),
                      ),
                      child: Text(
                        subtitle,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: c.accent, fontSize: 14),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: AppSpacing.xs),
              Icon(Icons.chevron_right, color: c.text2, size: 18),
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
      child: Icon(Icons.auto_stories_outlined, color: c.text2),
    );
  }
}

class _CollectionHeading extends StatelessWidget {
  const _CollectionHeading({
    required this.title,
    required this.count,
    required this.note,
  });
  final String title;
  final String count;
  final String note;
  @override
  Widget build(BuildContext context) => SizedBox(
    width: double.infinity,
    child: Wrap(
      alignment: WrapAlignment.spaceBetween,
      crossAxisAlignment: WrapCrossAlignment.center,
      spacing: AppSpacing.md,
      runSpacing: AppSpacing.xs,
      children: [
        Text(
          '$title · $count',
          style: Theme.of(
            context,
          ).textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w500),
        ),
        Text(note, style: Theme.of(context).textTheme.bodySmall),
      ],
    ),
  );
}

class _AuthorCard extends ConsumerWidget {
  const _AuthorCard({
    super.key,
    required this.author,
    required this.onRemove,
    required this.removing,
  });
  final FavoriteAuthor author;
  final VoidCallback onRemove;
  final bool removing;
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.appColors;
    final books = ref.watch(favoriteAuthorBooksProvider(author.author));
    void openWorks() => Navigator.push(
      context,
      MaterialPageRoute(builder: (_) => DiscoveryScreen(author: author.author)),
    );
    return Material(
      color: c.surface1,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(kRadiusCard),
        side: BorderSide(color: c.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                CircleAvatar(
                  radius: 22,
                  backgroundColor: c.accent.withValues(alpha: 0.10),
                  child: Icon(Icons.person_outline, color: c.accent, size: 22),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Tooltip(
                        message: author.author,
                        child: Text(
                          author.author,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xxs),
                      Text(
                        '${author.comicCount} 部作品',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpacing.xs),
                IconButton(
                  tooltip: removing ? '正在取消收藏作者' : '取消收藏作者',
                  onPressed: removing ? null : onRemove,
                  icon: removing
                      ? const SizedBox.square(
                          dimension: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Icon(Icons.star, color: c.star, size: 20),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.lg),
            if (books.isLoading && !books.hasValue)
              const SizedBox(
                height: 96,
                child: Center(child: CircularProgressIndicator(strokeWidth: 2)),
              )
            else if (books.hasError && !books.hasValue)
              TextButton.icon(
                onPressed: () =>
                    ref.invalidate(favoriteAuthorBooksProvider(author.author)),
                icon: const Icon(Icons.refresh, size: 16),
                label: const Text('封面加载失败，重试'),
              )
            else if (books.value?.isNotEmpty ?? false)
              Wrap(
                spacing: AppSpacing.sm,
                runSpacing: AppSpacing.sm,
                children: [
                  for (final comic in books.value!)
                    Tooltip(
                      message: comic.title,
                      child: SizedBox(
                        width: 72,
                        height: 96,
                        child: Material(
                          color: c.surface2,
                          borderRadius: BorderRadius.circular(kRadiusThumb),
                          clipBehavior: Clip.antiAlias,
                          child: InkWell(
                            onTap: () => Navigator.push(
                              context,
                              MaterialPageRoute(
                                builder: (_) => DetailScreen(comicId: comic.id),
                              ),
                            ),
                            child: comic.coverUrl == null
                                ? Icon(
                                    Icons.auto_stories_outlined,
                                    color: c.text2,
                                  )
                                : DisplayNetworkImage(
                                    comic.coverUrl!,
                                    errorBuilder: (_, _, _) => Icon(
                                      Icons.auto_stories_outlined,
                                      color: c.text2,
                                    ),
                                  ),
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            const SizedBox(height: AppSpacing.md),
            OutlinedButton.icon(
              onPressed: openWorks,
              icon: const Icon(Icons.north_east, size: 16),
              label: const Text('查看全部作品'),
            ),
          ],
        ),
      ),
    );
  }
}
