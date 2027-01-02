import 'package:material_ui/material_ui.dart';

import 'cover_favorite.dart';
import 'press_feedback.dart';
import 'display_network_image.dart';
import 'overflow_tooltip.dart';
import 'loading_placeholders.dart';
import '../models/comic.dart';
import '../theme.dart';
import '../utils/display_title.dart';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/personal_library.dart';

class ComicCard extends StatefulWidget {
  final Comic comic;
  final VoidCallback? onTap;
  final VoidCallback? onRemoveFavorite;
  final bool showAuthor;
  final bool removingFavorite;
  const ComicCard({
    super.key,
    required this.comic,
    this.onTap,
    this.onRemoveFavorite,
    this.removingFavorite = false,
    this.showAuthor = true,
  });

  static const shelfHoverInset = AppSpacing.xxs;
  static const textPadding = EdgeInsets.only(
    top: AppSpacing.xs,
    bottom: AppSpacing.inset,
  );
  static const lineGap = AppSpacing.inset;
  static double _titleHeight(TextScaler scaler) =>
      (scaler.scale(16) * 1.5).ceilToDouble();

  // 同一排使用相同的布局，避免加载完成或缺少统计时书架跳动。
  static bool _inlineCounts(TextScaler scaler, double width) =>
      width >= scaler.scale(16) * 13;

  static double textAreaHeight(
    TextScaler scaler,
    double width, {
    bool showAuthor = true,
  }) =>
      textPadding.vertical +
      _titleHeight(scaler) +
      (showAuthor || !_inlineCounts(scaler, width)
          ? lineGap + (scaler.scale(showAuthor ? 14 : 12) * 1.5).ceilToDouble()
          : 0);

  @override
  State<ComicCard> createState() => _ComicCardState();
}

class _ComicCardState extends State<ComicCard> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    final comic = widget.comic;
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: PressFeedback(
        enabled: widget.onTap != null && !widget.removingFavorite,
        fade: false,
        ignoreTopRight: comic.favorited && widget.onRemoveFavorite != null
            ? CoverFavorite.hitSize(context)
            : 0,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          curve: Curves.easeOut,
          decoration: BoxDecoration(
            // 零模糊的底色向外延伸，不占用封面空间，也不改变点击范围。
            borderRadius: BorderRadius.circular(kRadiusComicHover),
            boxShadow: [
              BoxShadow(
                color: c.text1.withValues(alpha: _hovered ? 0.05 : 0),
                spreadRadius: widget.showAuthor
                    ? AppSpacing.tight
                    : ComicCard.shelfHoverInset,
              ),
            ],
          ),
          child: Card(
            color: Colors.transparent,
            shape: const RoundedRectangleBorder(),
            clipBehavior: Clip.none,
            margin: EdgeInsets.zero,
            child: InkWell(
              hoverColor: Colors.transparent,
              borderRadius: BorderRadius.circular(kRadiusCard),
              onTap: widget.removingFavorite ? null : widget.onTap,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  AspectRatio(
                    aspectRatio: 3 / 4,
                    child: DecoratedBox(
                      decoration: comicCoverDecoration,
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(kRadiusComicCover),
                        child: Stack(
                          fit: StackFit.expand,
                          children: [
                            comic.coverUrl != null
                                ? DisplayNetworkImage(
                                    comic.coverUrl!,
                                    fit: BoxFit.cover,
                                    width: double.infinity,
                                    height: double.infinity,
                                    errorBuilder: (_, _, _) =>
                                        _placeholder(context),
                                  )
                                : _placeholder(context),
                            Positioned(
                              top: 8,
                              left: 8,
                              child: Consumer(
                                builder: (context, ref, _) {
                                  final seen = ref.watch(
                                    personalProvider(comic.serverUrl).select(
                                      (s) =>
                                          s.value?.book(comic.id)['seen']
                                              as int?,
                                    ),
                                  );
                                  final fresh =
                                      comic.favorited &&
                                      seen != null &&
                                      comic.chapterCount > seen;
                                  final status = ref.watch(
                                    personalProvider(
                                      comic.serverUrl,
                                    ).select((s) => s.value?.status(comic.id)),
                                  );
                                  if (status == null ||
                                      (!fresh &&
                                          status == ReadingState.unread)) {
                                    return const SizedBox.shrink();
                                  }
                                  return DecoratedBox(
                                    decoration: BoxDecoration(
                                      color: Colors.black.withValues(alpha: .7),
                                      borderRadius: BorderRadius.circular(5),
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 6,
                                        vertical: 3,
                                      ),
                                      child: Text(
                                        fresh ? '新章节' : status.label,
                                        style: const TextStyle(
                                          color: Colors.white,
                                          fontSize: 14,
                                        ),
                                      ),
                                    ),
                                  );
                                },
                              ),
                            ),
                            if (comic.favorited)
                              CoverFavorite(
                                removing: widget.removingFavorite,
                                onRemove: widget.onRemoveFavorite,
                              ),
                          ],
                        ),
                      ),
                    ),
                  ),
                  _Caption(comic: comic, showAuthor: widget.showAuthor),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _placeholder(BuildContext context) {
    final c = context.appColors;
    return Container(
      color: c.surface2,
      child: Icon(Icons.auto_stories_outlined, color: c.text2, size: 32),
    );
  }
}

class ComicCardSkeleton extends StatelessWidget {
  const ComicCardSkeleton({super.key, this.showAuthor = true});
  final bool showAuthor;

  @override
  Widget build(BuildContext context) => SkeletonPulse(
    child: Column(
      children: [
        const AspectRatio(
          aspectRatio: 3 / 4,
          child: SkeletonBlock(radius: kRadiusComicCover),
        ),
        _Caption(showAuthor: showAuthor),
      ],
    ),
  );
}

String _cardTitle(String raw) {
  final title = displayTitle(raw);
  if (title.startsWith('《') &&
      title.endsWith('》') &&
      title.indexOf('》') == title.length - 1) {
    final inner = title.substring(1, title.length - 1).trim();
    if (inner.isNotEmpty && !inner.contains('《')) return inner;
  }
  return title;
}

class _Caption extends StatelessWidget {
  const _Caption({this.comic, required this.showAuthor});

  final Comic? comic;
  final bool showAuthor;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final scaler = MediaQuery.textScalerOf(context);
      final width = box.maxWidth;
      final inline = !showAuthor && ComicCard._inlineCounts(scaler, width);
      final colors = context.appColors;
      final book = comic;

      Text line(String text, double size, {bool title = false}) => Text(
        text,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        strutStyle: StrutStyle(
          fontFamily: appFontFamily,
          fontSize: size,
          height: 1.5,
          forceStrutHeight: true,
        ),
        style: TextStyle(
          fontSize: size,
          height: 1.5,
          fontWeight: title ? FontWeight.w600 : FontWeight.w400,
          color: title ? colors.text1 : colors.text2,
        ),
      );

      final title = book == null
          ? const SkeletonBlock(height: 14)
          : OverflowTooltip(
              child: line(_cardTitle(book.title), 16, title: true),
            );
      final counts = book == null
          ? const SkeletonBlock(width: 64, height: 10)
          : book.chapterCount > 0
          ? OverflowTooltip(
              child: line('${book.chapterCount} 话 · ${book.imageCount} 页', 12),
            )
          : null;

      Widget withCounts(Widget label) => Row(
        children: [
          Expanded(child: label),
          if (counts != null) ...[
            SizedBox(width: width < 180 ? AppSpacing.xxs : AppSpacing.xs),
            ConstrainedBox(
              constraints: BoxConstraints(
                maxWidth: width * (inline ? 0.5 : 0.6),
              ),
              child: counts,
            ),
          ],
        ],
      );

      return SizedBox(
        height: ComicCard.textAreaHeight(scaler, width, showAuthor: showAuthor),
        child: Padding(
          padding: ComicCard.textPadding,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                height: ComicCard._titleHeight(scaler),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: inline ? withCounts(title) : title,
                ),
              ),
              if (!inline) ...[
                const SizedBox(height: ComicCard.lineGap),
                Expanded(
                  child: Align(
                    alignment: Alignment.centerLeft,
                    child: showAuthor
                        ? withCounts(
                            book == null
                                ? const SkeletonBlock(height: 10)
                                : line(book.author ?? '未知作者', 14),
                          )
                        : counts,
                  ),
                ),
              ],
            ],
          ),
        ),
      );
    },
  );
}
