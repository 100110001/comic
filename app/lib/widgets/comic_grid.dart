import 'package:material_ui/material_ui.dart';

import '../models/comic.dart';
import '../platform.dart';
import '../theme.dart';
import 'comic_card.dart';
import 'status_views.dart';

/// 按可用宽度返回漫画网格的列数：
/// <480 → 2 列；480–599 → 3 列；600–899 → 4 列；900–1199 → 5 列；
/// 1200–1599 → 6 列；≥1600 → 7 列。
int comicGridColumns(double width) {
  if (width < 480) return 2;
  if (width < 600) return 3;
  if (width < 900) return 4;
  if (width < 1200) return 5;
  if (width < 1600) return 6;
  return 7;
}

/// 网格和横向书架按同一可用宽度排版。
class ComicGridLayout {
  ComicGridLayout(double width, double padding)
    : columns = comicGridColumns(width),
      spacing = width < 600 ? 10 : 20,
      contentWidth = width - 2 * padding;

  final int columns;
  final double spacing;
  final double contentWidth;

  double get cardWidth => (contentWidth + spacing) / columns - spacing;
  double cardHeight(TextScaler scaler, {bool showAuthor = true}) =>
      cardWidth * 4 / 3 +
      ComicCard.textAreaHeight(scaler, cardWidth, showAuthor: showAuthor);
}

/// 漫画网格占满可用宽度，按列数等分内容区。
class ComicGrid extends StatelessWidget {
  final List<Comic> comics;
  final bool loading;
  final double bottomPadding;
  final ScrollController? controller;
  final void Function(Comic comic)? onTap;
  final ValueChanged<Comic>? onRemoveFavorite;
  final Set<int> removingFavoriteIds;
  final ValueChanged<int>? onColumnsChanged;
  final String emptyMessage;
  const ComicGrid({
    super.key,
    required this.comics,
    required this.loading,
    this.bottomPadding = 0,
    this.controller,
    this.onTap,
    this.onRemoveFavorite,
    this.removingFavoriteIds = const {},
    this.onColumnsChanged,
    this.emptyMessage = '书库里还没有漫画',
  });

  static double horizontalPadding(BuildContext context) =>
      isDesktopAt(MediaQuery.sizeOf(context).width)
      ? AppSpacing.lg
      : AppSpacing.md;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (ctx, constraints) {
        final padding = horizontalPadding(ctx);
        final layout = ComicGridLayout(constraints.maxWidth, padding);
        final columns = layout.columns;
        if (onColumnsChanged != null) {
          WidgetsBinding.instance.addPostFrameCallback((_) {
            if (ctx.mounted) onColumnsChanged!(columns);
          });
        }
        final scaler = MediaQuery.textScalerOf(ctx);
        return Stack(
          children: [
            GridView.builder(
              controller: controller,
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.fromLTRB(
                padding,
                8,
                padding,
                AppSpacing.lg + bottomPadding,
              ),
              gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                crossAxisCount: columns,
                mainAxisExtent: layout.cardHeight(scaler),
                crossAxisSpacing: layout.spacing,
                mainAxisSpacing: layout.spacing,
              ),
              itemCount:
                  comics.length +
                  (loading ? columns * (comics.isEmpty ? 3 : 1) : 0),
              itemBuilder: (ctx, i) {
                if (i >= comics.length) {
                  return Semantics(
                    label: i == comics.length ? '正在加载漫画' : null,
                    child: const ComicCardSkeleton(),
                  );
                }
                final comic = comics[i];
                return ComicCard(
                  key: ValueKey(comic.id),
                  comic: comic,
                  onTap: onTap == null ? null : () => onTap!(comic),
                  onRemoveFavorite: onRemoveFavorite == null
                      ? null
                      : () => onRemoveFavorite!(comic),
                  removingFavorite: removingFavoriteIds.contains(comic.id),
                );
              },
            ),
            if (comics.isEmpty && !loading)
              IgnorePointer(
                child: StatusView(
                  icon: Icons.auto_stories_outlined,
                  message: emptyMessage,
                ),
              ),
          ],
        );
      },
    );
  }
}
