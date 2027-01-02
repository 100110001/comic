import 'package:material_ui/material_ui.dart';

import '../models/chapter.dart';
import '../theme.dart';
import 'side_panel.dart';
import '../utils/display_title.dart';
import 'overflow_tooltip.dart';

class ChapterDrawer extends StatelessWidget {
  final List<Chapter> chapters;
  final int currentIndex;
  final ValueChanged<int> onSelect;
  const ChapterDrawer({
    super.key,
    required this.chapters,
    required this.currentIndex,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) => Drawer(
    child: ChapterDirectory(
      chapters: chapters,
      currentIndex: currentIndex,
      onSelect: onSelect,
    ),
  );
}

/// 桌面侧栏与手机底部面板共用的章节内容。
class ChapterDirectory extends StatelessWidget {
  final bool embedded;
  final List<Chapter> chapters;
  final int currentIndex;
  final ValueChanged<int> onSelect;
  const ChapterDirectory({
    super.key,
    this.embedded = false,
    required this.chapters,
    required this.currentIndex,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    return SafeArea(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: embedded
                ? EdgeInsets.fromLTRB(
                    SidePanel.readerInset(context),
                    12,
                    SidePanel.readerInset(context),
                    8,
                  )
                : const EdgeInsets.fromLTRB(
                    AppSpacing.lg,
                    AppSpacing.md,
                    AppSpacing.md,
                    AppSpacing.md,
                  ),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (!embedded)
                        Text(
                          '目录',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      if (!embedded) const SizedBox(height: AppSpacing.xxs),
                      Text(
                        '共 ${chapters.length} 章',
                        style: Theme.of(context).textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                if (!embedded)
                  IconButton(
                    tooltip: '关闭目录',
                    icon: const Icon(Icons.close),
                    onPressed: () => Navigator.pop(context),
                  ),
              ],
            ),
          ),
          Expanded(
            child: chapters.isEmpty
                ? Center(
                    child: Text('暂无章节', style: TextStyle(color: c.text2)),
                  )
                : ListView.builder(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.sm,
                      0,
                      AppSpacing.sm,
                      AppSpacing.md,
                    ),
                    itemCount: chapters.length,
                    itemBuilder: (ctx, i) {
                      final selected = i == currentIndex;
                      final chapter = chapters[i];
                      return Padding(
                        padding: const EdgeInsets.only(bottom: AppSpacing.xxs),
                        child: ListTile(
                          minTileHeight:
                              Theme.of(ctx).materialTapTargetSize ==
                                  MaterialTapTargetSize.padded
                              ? kMinInteractiveDimension
                              : ControlSize.row,
                          visualDensity: VisualDensity.standard,
                          minVerticalPadding: 4,
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.sm,
                          ),
                          selected: selected,
                          selectedTileColor: c.accent.withValues(alpha: 0.10),
                          title: OverflowTooltip(
                            child: Text(
                              displayTitle(chapter.title),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: Theme.of(ctx).textTheme.bodyMedium
                                  ?.copyWith(
                                    color: selected ? c.accent : c.text1,
                                    fontWeight: selected
                                        ? FontWeight.w500
                                        : FontWeight.w400,
                                  ),
                            ),
                          ),
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              if (chapter.imageCount != null)
                                Text(
                                  '${chapter.imageCount} 张',
                                  style: Theme.of(ctx).textTheme.bodySmall,
                                ),
                              const SizedBox(width: AppSpacing.xs),
                              SizedBox.square(
                                dimension: ControlSize.icon,
                                child: selected
                                    ? Icon(
                                        Icons.check,
                                        size: ControlSize.icon,
                                        color: c.accent,
                                      )
                                    : null,
                              ),
                            ],
                          ),
                          onTap: () => onSelect(i),
                        ),
                      );
                    },
                  ),
          ),
        ],
      ),
    );
  }
}
