import 'dart:ui' show PointerDeviceKind;

import 'package:material_ui/material_ui.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/comic.dart';
import '../models/favorite_author.dart';
import '../models/reading_progress_entry.dart';
import '../platform.dart';
import '../providers/comics_providers.dart';
import '../providers/reading_progress_provider.dart';
import '../providers/server_provider.dart';
import '../screens/detail_screen.dart';
import '../screens/discovery_screen.dart';
import '../providers/personal_library.dart';
import '../theme.dart';
import 'page_heading.dart';
import '../utils/user_error.dart';
import 'status_views.dart';
import 'comic_grid.dart';
import 'comic_card.dart';
import 'cover_favorite.dart';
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
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(success)));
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

class RecentReadingList extends ConsumerWidget {
  const RecentReadingList({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final async = ref.watch(currentRecentReadingWithLocalProvider);
    final favorites = ref.watch(currentFavoritesProvider).value;
    final ids = {for (final comic in favorites ?? const <Comic>[]) comic.id};
    final mutations = ref.watch(favoriteMutationsProvider);

    final items =
        ref.watch(recentReadingListProvider) ?? const <ReadingProgressEntry>[];
    final loading = async.isLoading && !async.hasValue;

    return RefreshIndicator(
      onRefresh: () => _runCollectionAction(context, ref, () async {
        ref.invalidate(favoritesProvider);
        ref.invalidate(recentReadingProvider);
        await ref.read(recentReadingProvider.future);
      }, failure: '刷新最近阅读失败'),
      child: async.hasError && !async.hasValue && !loading
          ? StatusView(
              icon: Icons.cloud_off,
              message: userMessageFor(async.error, fallback: '加载失败'),
              actionLabel: '重试',
              onAction: () => ref.invalidate(recentReadingProvider),
            )
          : items.isEmpty && !loading
          ? const EmptyListView(message: '暂无最近阅读')
          : ComicGrid(
              comics: [
                for (final item in items)
                  item.comic.withFavorited(ids.contains(item.comic.id)),
              ],
              loading: loading,
              onTap: (comic) => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => DetailScreen(comicId: comic.id),
                ),
              ),
              removingFavoriteIds: mutations.comics,
              onRemoveFavorite: (comic) =>
                  removeCoverFavorite(context, ref, comic.id),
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
    final loading = async.isLoading && !async.hasValue;

    return RefreshIndicator(
      onRefresh: () => _runCollectionAction(context, ref, () async {
        ref.invalidate(favoritesProvider);
        await ref.read(favoritesProvider.future);
      }, failure: '刷新收藏失败'),
      child: loading
          ? const ComicGrid(
              comics: [],
              loading: true,
              bottomPadding: AppSpacing.xs,
            )
          : async.hasError && !async.hasValue
          ? StatusView(
              icon: Icons.cloud_off,
              message: userMessageFor(async.error, fallback: '加载失败'),
              actionLabel: '重试',
              onAction: () => ref.invalidate(favoritesProvider),
            )
          : items.isEmpty
          ? const EmptyListView(message: '暂无收藏')
          : ComicGrid(
              comics: items.map((comic) => comic.withFavorited(true)).toList(),
              loading: false,
              bottomPadding: AppSpacing.xs,
              removingFavoriteIds: mutations.comics,
              onRemoveFavorite: (comic) =>
                  removeCoverFavorite(context, ref, comic.id),
              onTap: (comic) => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => DetailScreen(comicId: comic.id),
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

    return RefreshIndicator(
      onRefresh: () => _runCollectionAction(context, ref, () async {
        ref.invalidate(authorShelfPageProvider);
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
          : ListView.separated(
              padding: EdgeInsets.symmetric(
                horizontal: ComicGrid.horizontalPadding(context),
              ).copyWith(bottom: AppSpacing.xl),
              physics: const AlwaysScrollableScrollPhysics(),
              itemCount: items.length,
              separatorBuilder: (_, _) => const Divider(height: 24),
              itemBuilder: (context, i) {
                final author = items[i];
                return _AuthorShelf(
                  key: ValueKey(author.author),
                  author: author,
                  removing: mutations.authorBusy(author.author),
                  onRemove: () => _runCollectionAction(
                    feedbackContext,
                    ref,
                    () => ref
                        .read(favoriteMutationsProvider.notifier)
                        .setAuthorFavorite(
                          author: author.author,
                          favorited: false,
                        ),
                    failure: '取消收藏作者失败',
                    success: '已取消收藏作者',
                  ),
                );
              },
            ),
    );
  }
}

// 书架只放宽悬停底色所需的裁切范围，保留原有的分页宽度与边缘对齐。
class _ShelfClipper extends CustomClipper<Rect> {
  const _ShelfClipper();

  @override
  Rect getClip(Size size) =>
      (Offset.zero & size).inflate(ComicCard.shelfHoverInset);

  @override
  bool shouldReclip(_ShelfClipper oldClipper) => false;
}

class _AuthorShelf extends StatefulWidget {
  const _AuthorShelf({
    super.key,
    required this.author,
    required this.removing,
    required this.onRemove,
  });
  final FavoriteAuthor author;
  final bool removing;
  final VoidCallback onRemove;
  @override
  State<_AuthorShelf> createState() => _AuthorShelfState();
}

class _AuthorShelfState extends State<_AuthorShelf> {
  final scroll = ScrollController();
  @override
  void dispose() {
    scroll.dispose();
    super.dispose();
  }

  void move(int direction, double pageWidth, double extent) {
    final position = scroll.position;
    // 末页可能只剩半屏，向左仍回到前一整屏的起点。
    final page = direction > 0
        ? ((position.pixels + 1) / pageWidth).floor() + 1
        : ((position.pixels - 1) / pageWidth).ceil() - 1;
    final target = (page * pageWidth).clamp(0.0, extent);
    if (MediaQuery.disableAnimationsOf(context)) {
      scroll.jumpTo(target);
    } else {
      scroll.animateTo(
        target,
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOut,
      );
    }
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final name = widget.author.author;
      final count = widget.author.comicCount;
      final padding = ComicGrid.horizontalPadding(context);
      final layout = ComicGridLayout(box.maxWidth + padding * 2, padding);
      final step = layout.cardWidth + layout.spacing;
      final pageWidth = layout.columns * step;
      final extent = (count - layout.columns) * step;
      final showArrows = box.maxWidth >= 600 && extent > 1;
      final behavior = ScrollConfiguration.of(context);
      final desktop = isDesktopAt(MediaQuery.sizeOf(context).width);
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Row(
                  children: [
                    Flexible(
                      child: Semantics(
                        hint: '查看全部作品',
                        child: InkWell(
                          onTap: () => Navigator.push(
                            context,
                            MaterialPageRoute(
                              builder: (_) => DiscoveryScreen(author: name),
                            ),
                          ),
                          child: ConstrainedBox(
                            constraints: const BoxConstraints(
                              minHeight: kMinInteractiveDimension,
                            ),
                            child: Align(
                              alignment: Alignment.centerLeft,
                              widthFactor: 1,
                              child: HeadingLabel(
                                title: name,
                                subtitle: '$count 部作品',
                                showChevron: true,
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                    IconButton(
                      tooltip: '取消收藏作者',
                      padding: EdgeInsets.zero,
                      onPressed: widget.removing ? null : widget.onRemove,
                      icon: widget.removing
                          ? const SizedBox.square(
                              dimension: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Icon(Icons.star, color: context.appColors.star),
                    ),
                  ],
                ),
              ),
              if (showArrows)
                ListenableBuilder(
                  listenable: scroll,
                  builder: (context, child) {
                    final offset = scroll.hasClients
                        ? scroll.offset
                        : scroll.initialScrollOffset;
                    return Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        IconButton(
                          tooltip: '向左滚动',
                          onPressed: offset <= 1
                              ? null
                              : () => move(-1, pageWidth, extent),
                          icon: const Icon(Icons.chevron_left),
                        ),
                        IconButton(
                          tooltip: '向右滚动',
                          onPressed: offset >= extent - 1
                              ? null
                              : () => move(1, pageWidth, extent),
                          icon: const Icon(Icons.chevron_right),
                        ),
                      ],
                    );
                  },
                ),
            ],
          ),
          if (count > 0)
            SizedBox(
              height: layout.cardHeight(
                MediaQuery.textScalerOf(context),
                showAuthor: false,
              ),
              child: ClipRect(
                clipper: const _ShelfClipper(),
                child: ScrollConfiguration(
                  behavior: desktop
                      ? behavior.copyWith(
                          dragDevices: {
                            ...behavior.dragDevices,
                            PointerDeviceKind.mouse,
                          },
                        )
                      : behavior,
                  child: ListView.separated(
                    clipBehavior: Clip.none,
                    key: PageStorageKey('shelf:$name'),
                    controller: scroll,
                    scrollDirection: Axis.horizontal,
                    itemCount: count,
                    separatorBuilder: (_, _) => SizedBox(width: layout.spacing),
                    itemBuilder: (ctx, i) => SizedBox(
                      width: layout.cardWidth,
                      child: Consumer(
                        builder: (ctx, ref, _) {
                          final page = i ~/ authorShelfPageSize + 1;
                          final provider = authorShelfPageProvider((
                            author: name,
                            page: page,
                          ));
                          final books = ref.watch(provider);
                          if (books.hasError) {
                            return Center(
                              child: IconButton(
                                tooltip: '重试',
                                icon: const Icon(Icons.refresh),
                                onPressed: () => ref.invalidate(provider),
                              ),
                            );
                          }
                          if (!books.hasValue) {
                            return const ComicCardSkeleton(showAuthor: false);
                          }
                          final index = i % authorShelfPageSize;
                          if (index >= books.requireValue.length) {
                            return const SizedBox.shrink();
                          }
                          final comic = books.requireValue[index];
                          return ComicCard(
                            showAuthor: false,
                            comic: comic,
                            onTap: () => Navigator.push(
                              ctx,
                              MaterialPageRoute(
                                builder: (_) => DetailScreen(comicId: comic.id),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );
}
