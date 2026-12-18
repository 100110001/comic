import 'package:flutter/material.dart';
import 'display_network_image.dart';
import '../models/comic.dart';
import '../theme.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../providers/personal_library.dart';
import '../providers/reading_progress_provider.dart';

class ComicCard extends StatefulWidget {
  final Comic comic;
  final VoidCallback? onTap;
  final VoidCallback? onRemoveFavorite;
  final bool removingFavorite;
  const ComicCard({
    super.key,
    required this.comic,
    this.onTap,
    this.onRemoveFavorite,
    this.removingFavorite = false,
  });

  static const textPadding = EdgeInsets.symmetric(vertical: AppSpacing.xxs);
  static const lineGap = AppSpacing.xxs;

  /// 与网格共享文字区高度，预留单行标题和单行作者。
  static double textAreaHeight(TextScaler scaler) =>
      textPadding.vertical +
      (scaler.scale(16) * 1.4).ceilToDouble() +
      lineGap +
      (scaler.scale(14) * 1.4).ceilToDouble();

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
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        curve: Curves.easeOut,
        decoration: BoxDecoration(
          color: _hovered
              ? c.text1.withValues(alpha: 0.05)
              : Colors.transparent,
          borderRadius: BorderRadius.circular(kRadiusCard),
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
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(kRadiusThumb),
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
                                      s.value?.book(comic.id)['seen'] as int?,
                                ),
                              );
                              final fresh =
                                  comic.favorited &&
                                  seen != null &&
                                  comic.chapterCount > seen;
                              final started = ref.watch(
                                startedComicIdsProvider.select(
                                  (ids) => ids.contains(comic.id),
                                ),
                              );
                              final status = ref.watch(
                                personalProvider(comic.serverUrl).select(
                                  (s) => s.value?.status(
                                    comic.id,
                                    started: started,
                                  ),
                                ),
                              );
                              if (status == null ||
                                  (!fresh && status == ReadingState.unread)) {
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
                          Positioned(
                            top: 8,
                            right: 8,
                            child: Container(
                              padding: EdgeInsets.all(
                                widget.onRemoveFavorite == null ? 6 : 0,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.65),
                                borderRadius: BorderRadius.circular(
                                  kRadiusThumb,
                                ),
                              ),
                              child: widget.onRemoveFavorite != null
                                  ? IconButton(
                                      tooltip: widget.removingFavorite
                                          ? '正在取消收藏'
                                          : '取消收藏',
                                      onPressed: widget.removingFavorite
                                          ? null
                                          : widget.onRemoveFavorite,
                                      icon: widget.removingFavorite
                                          ? const SizedBox.square(
                                              dimension: 18,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                                color: Colors.white,
                                              ),
                                            )
                                          : Icon(
                                              Icons.favorite,
                                              color: c.favorite,
                                              size: 20,
                                            ),
                                    )
                                  : Icon(
                                      Icons.favorite,
                                      color: c.favorite,
                                      size: 16,
                                    ),
                            ),
                          ),
                        Positioned(
                          left: 8,
                          right: 8,
                          bottom: 8,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: AppSpacing.xxs,
                                vertical: 2.5,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.black.withValues(alpha: 0.55),
                                borderRadius: BorderRadius.circular(
                                  kRadiusSmall,
                                ),
                              ),
                              child: Text(
                                '${comic.chapterCount}话 · ${comic.imageCount}P',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  color: Colors.white,
                                  fontSize: 12,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                SizedBox(
                  height: ComicCard.textAreaHeight(
                    MediaQuery.textScalerOf(context),
                  ),
                  child: Padding(
                    padding: ComicCard.textPadding,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Tooltip(
                          message: comic.title,
                          child: Text(
                            comic.title,
                            maxLines: 1,
                            textHeightBehavior: const TextHeightBehavior(
                              applyHeightToFirstAscent: true,
                              applyHeightToLastDescent: true,
                            ),
                            strutStyle: const StrutStyle(
                              fontSize: 16,
                              height: 1.4,
                              forceStrutHeight: true,
                            ),
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              color: c.text1,
                              fontSize: 16,
                              height: 1.4,
                              fontWeight: FontWeight.w500,
                            ),
                          ),
                        ),
                        const Spacer(),
                        const SizedBox(height: ComicCard.lineGap),
                        Text(
                          comic.author ?? '未知作者',
                          maxLines: 1,
                          strutStyle: const StrutStyle(
                            fontSize: 14,
                            height: 1.4,
                            forceStrutHeight: true,
                          ),
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            color: c.text2,
                            fontSize: 14,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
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
