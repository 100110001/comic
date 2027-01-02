import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import '../platform.dart';

/// 桌面贴右边，手机贴底边，仅露出的两个角使用圆角。
class SidePanel extends StatelessWidget {
  const SidePanel({
    super.key,
    required this.desktop,
    required this.child,
    this.mobileRadius = kRadiusFloat,
  });

  final bool desktop;
  final double mobileRadius;
  final Widget child;

  static double inset(BuildContext context) =>
      isDesktopAt(MediaQuery.sizeOf(context).width)
      ? AppSpacing.lg
      : AppSpacing.md;

  static double readerInset(BuildContext context) =>
      isDesktopAt(MediaQuery.sizeOf(context).width)
      ? AppSpacing.lg
      : AppSpacing.roomy;

  static const width = 460.0;
  static const heightFactor = .88;
  static const _radius = Radius.circular(kRadiusFloat);

  @override
  Widget build(BuildContext context) => Material(
    color: context.appColors.surface1,
    surfaceTintColor: Colors.transparent,
    elevation: 12,
    borderRadius: desktop
        ? const BorderRadius.horizontal(left: _radius)
        : BorderRadius.vertical(top: Radius.circular(mobileRadius)),
    clipBehavior: Clip.antiAlias,
    child: SafeArea(top: desktop, child: child),
  );
}

class PanelHeader extends StatelessWidget {
  const PanelHeader({
    super.key,
    required this.title,
    required this.onClose,
    this.closeLabel = '关闭',
    this.actions = const [],
    this.showDivider = true,
    this.padding,
  });

  final Widget title;
  final VoidCallback onClose;
  final String closeLabel;
  final List<Widget> actions;
  final bool showDivider;
  final EdgeInsets? padding;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      Padding(
        padding:
            padding ?? EdgeInsets.fromLTRB(SidePanel.inset(context), 8, 8, 8),
        child: Row(
          children: [
            Expanded(
              child: DefaultTextStyle.merge(
                style: Theme.of(context).textTheme.titleMedium,
                child: title,
              ),
            ),
            const SizedBox(width: 8),
            ...actions,
            IconButton(
              tooltip: closeLabel,
              onPressed: onClose,
              icon: const Icon(Icons.close),
            ),
          ],
        ),
      ),
      if (showDivider) const Divider(),
    ],
  );
}
