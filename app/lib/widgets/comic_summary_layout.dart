import 'package:material_ui/material_ui.dart';

import '../platform.dart';
import '../theme.dart';

/// 书籍信息与加载占位使用同一套封面比例、面板和操作栏位置。
class ComicSummaryLayout extends StatelessWidget {
  const ComicSummaryLayout({
    super.key,
    required this.wide,
    required this.cover,
    required this.info,
    required this.actions,
  });

  final bool wide;
  final Widget cover;
  final Widget info;
  final Widget actions;

  @override
  Widget build(BuildContext context) {
    final coverWidth = wide ? 132.0 : 96.0;
    final gap = wide ? AppSpacing.roomy : AppSpacing.sm;
    final summary = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            SizedBox(
              width: coverWidth,
              height: coverWidth * 4 / 3,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(kRadiusThumb),
                child: cover,
              ),
            ),
            SizedBox(width: gap),
            Expanded(
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: coverWidth * 4 / 3),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    info,
                    if (wide)
                      Padding(
                        padding: EdgeInsets.only(top: gap),
                        child: actions,
                      ),
                  ],
                ),
              ),
            ),
          ],
        ),
        if (!wide) ...[SizedBox(height: gap), actions],
      ],
    );
    if (!wide) return summary;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.md),
        child: summary,
      ),
    );
  }
}

/// 手机平分整行，桌面按按钮内容定宽。
class ComicSummaryActions extends StatelessWidget {
  const ComicSummaryActions({
    super.key,
    required this.read,
    required this.favorite,
  });

  final Widget read;
  final Widget favorite;

  @override
  Widget build(BuildContext context) {
    if (isDesktopAt(MediaQuery.sizeOf(context).width)) {
      return Wrap(
        spacing: AppSpacing.xs,
        runSpacing: AppSpacing.xs,
        children: [read, favorite],
      );
    }
    return Row(
      children: [
        Expanded(child: read),
        const SizedBox(width: AppSpacing.xs),
        Expanded(child: favorite),
      ],
    );
  }
}
