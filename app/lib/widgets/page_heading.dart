import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// 工作台式页头，窄屏和大字体时操作自然换行。
class PageHeading extends StatelessWidget {
  const PageHeading({
    super.key,
    required this.title,
    required this.subtitle,
    this.action,
  });

  final String title;
  final String subtitle;
  final Widget? action;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final heading = ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Align(
          alignment: Alignment.centerLeft,
          child: HeadingLabel(title: title, subtitle: subtitle, large: true),
        ),
      );
      if (action == null) return heading;
      if (constraints.maxWidth < 520 ||
          MediaQuery.textScalerOf(context).scale(16) > 22) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            heading,
            const SizedBox(height: AppSpacing.sm),
            action!,
          ],
        );
      }
      return Row(
        children: [
          Expanded(child: heading),
          const SizedBox(width: AppSpacing.lg),
          action!,
        ],
      );
    },
  );
}

/// 标题、数量和图标沿同一水平中心线排列，空间不足时数量和箭头一起换行。
class HeadingLabel extends StatelessWidget {
  const HeadingLabel({
    super.key,
    required this.title,
    required this.subtitle,
    this.large = false,
    this.showChevron = false,
  });
  final String title;
  final String subtitle;
  final bool large;
  final bool showChevron;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context).textTheme;
    final style = (large ? theme.titleLarge : theme.titleMedium)?.copyWith(
      height: 1.4,
      leadingDistribution: TextLeadingDistribution.even,
    );
    final label = Text(
      title,
      style: style,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
    );
    if (subtitle.isEmpty) return label;
    final countText = Text(
      subtitle,
      style: theme.bodySmall?.copyWith(
        height: 1.4,
        leadingDistribution: TextLeadingDistribution.even,
      ),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
    );
    final count = showChevron
        ? Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Flexible(child: countText),
              const SizedBox(width: 4),
              Icon(
                Icons.chevron_right,
                size: ControlSize.icon,
                color: context.appColors.text2,
              ),
            ],
          )
        : countText;
    return LayoutBuilder(
      builder: (context, box) {
        final scaler = MediaQuery.textScalerOf(context);
        final available =
            box.maxWidth -
            scaler.scale(14) * 5 -
            AppSpacing.xs -
            (showChevron ? ControlSize.icon + 4 : 0);
        if (available < scaler.scale(style!.fontSize!) * title.length) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: [label, count],
          );
        }
        return Row(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.center,
          children: [
            label,
            const SizedBox(width: AppSpacing.xs),
            Flexible(child: count),
          ],
        );
      },
    );
  }
}
