import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'comic_summary_layout.dart';

/// 一组占位共用一个轻量呼吸动画，不参与数据加载。
class SkeletonPulse extends StatefulWidget {
  const SkeletonPulse({super.key, required this.child});
  final Widget child;

  @override
  State<SkeletonPulse> createState() => _SkeletonPulseState();
}

class _SkeletonPulseState extends State<SkeletonPulse>
    with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(
    vsync: this,
    value: 1,
    duration: const Duration(milliseconds: 1000),
  );
  Timer? _delay;
  late final _opacity = Tween<double>(
    begin: 0.55,
    end: 1,
  ).animate(CurvedAnimation(parent: _controller, curve: Curves.easeInOut));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context) ||
        !TickerMode.valuesOf(context).enabled) {
      _delay?.cancel();
      _delay = null;
      _controller.stop();
      _controller.value = 1;
    } else if (!_controller.isAnimating && _delay == null) {
      // 快请求只显示静态占位，不强制延长等待。
      _delay = Timer(const Duration(milliseconds: 150), () {
        _delay = null;
        if (mounted) _controller.repeat(reverse: true);
      });
    }
  }

  @override
  void dispose() {
    _delay?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: FadeTransition(opacity: _opacity, child: widget.child),
  );
}

class SkeletonBlock extends StatelessWidget {
  const SkeletonBlock({super.key, this.width, this.height, this.radius = 8});
  final double? width;
  final double? height;
  final double radius;

  @override
  Widget build(BuildContext context) => Container(
    width: width,
    height: height,
    decoration: BoxDecoration(
      color: context.appColors.surface2,
      borderRadius: BorderRadius.circular(radius),
    ),
  );
}

/// 首帧尚未解码时也显示占位；命中同步缓存或减少动画时直接呈现。
Widget imageFrame(
  BuildContext context,
  Widget child,
  int? frame,
  bool synchronous, {
  required Widget placeholder,
}) {
  if (frame == null) return placeholder;
  if (synchronous || MediaQuery.disableAnimationsOf(context)) return child;
  return TweenAnimationBuilder<double>(
    tween: Tween(begin: 0, end: 1),
    duration: const Duration(milliseconds: 180),
    child: child,
    builder: (_, opacity, child) => Opacity(opacity: opacity, child: child),
  );
}

class ImageLoadingPlaceholder extends StatelessWidget {
  const ImageLoadingPlaceholder({
    super.key,
    this.progress,
    this.label = '正在加载图片',
  });
  final ImageChunkEvent? progress;
  final String label;

  @override
  Widget build(BuildContext context) {
    final total = progress?.expectedTotalBytes;
    final value = total != null && total > 0
        ? (progress!.cumulativeBytesLoaded / total).clamp(0.0, 1.0)
        : null;
    return Semantics(
      label: label,
      child: ColoredBox(
        color: context.appColors.readerBar,
        child: LayoutBuilder(
          builder: (context, constraints) => Center(
            child: SingleChildScrollView(
              padding: const EdgeInsets.all(AppSpacing.sm),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  SkeletonPulse(
                    child: Icon(
                      Icons.auto_stories_outlined,
                      size: 32,
                      color: context.appColors.text2,
                    ),
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  Text(
                    label,
                    textAlign: TextAlign.center,
                    style: TextStyle(color: context.appColors.text2),
                  ),
                  if (value != null) ...[
                    const SizedBox(height: AppSpacing.sm),
                    SizedBox(
                      width: 120,
                      child: LinearProgressIndicator(value: value),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// 详情占位与正文保持相同的封面和操作区尺寸。
class ComicInfoSkeleton extends StatelessWidget {
  const ComicInfoSkeleton({
    super.key,
    this.chapters = false,
    this.wide = false,
    this.inset = AppSpacing.md,
  });
  final bool chapters;
  final bool wide;
  final double inset;

  @override
  Widget build(BuildContext context) {
    final header = ComicSummaryLayout(
      wide: wide,
      cover: const SkeletonBlock(),
      info: const Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SkeletonBlock(height: 28, width: 260),
          SizedBox(height: AppSpacing.md),
          SkeletonBlock(height: 16, width: 160),
          SizedBox(height: AppSpacing.md),
          SkeletonBlock(height: 24, width: 148),
        ],
      ),
      actions: const ComicSummaryActions(
        read: SkeletonBlock(width: 104, height: ControlSize.height),
        favorite: SkeletonBlock(width: 104, height: ControlSize.height),
      ),
    );
    final list = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        const SkeletonBlock(width: 110, height: 24),
        const SizedBox(height: AppSpacing.lg),
        for (var i = 0; i < 5; i++)
          const Padding(
            padding: EdgeInsets.only(bottom: AppSpacing.sm),
            child: SkeletonBlock(height: 56),
          ),
      ],
    );
    return Semantics(
      label: '正在加载漫画',
      child: SingleChildScrollView(
        padding: EdgeInsets.symmetric(
          horizontal: inset,
          vertical: AppSpacing.md,
        ),
        child: SkeletonPulse(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              header,
              if (chapters) ...[const SizedBox(height: AppSpacing.md), list],
            ],
          ),
        ),
      ),
    );
  }
}

class ReadingListSkeleton extends StatelessWidget {
  const ReadingListSkeleton({super.key});

  @override
  Widget build(BuildContext context) => Semantics(
    label: '正在加载书库',
    child: SkeletonPulse(
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(AppSpacing.md),
        itemCount: 6,
        separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.md),
        itemBuilder: (_, _) => const Row(
          children: [
            SkeletonBlock(width: 66, height: 88),
            SizedBox(width: AppSpacing.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SkeletonBlock(height: 18),
                  SizedBox(height: AppSpacing.sm),
                  SkeletonBlock(height: 12, width: 120),
                  SizedBox(height: AppSpacing.sm),
                  SkeletonBlock(height: 12, width: 160),
                ],
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
