import 'package:material_ui/material_ui.dart';

import '../theme.dart';

/// 桌面贴右边，手机贴底边，仅露出的两个角使用圆角。
class SidePanel extends StatelessWidget {
  const SidePanel({super.key, required this.desktop, required this.child});

  final bool desktop;
  final Widget child;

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
        : const BorderRadius.vertical(top: _radius),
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
  });

  final Widget title;
  final VoidCallback onClose;
  final String closeLabel;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) => Column(
    mainAxisSize: MainAxisSize.min,
    children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(24, 8, 8, 8),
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
      const Divider(),
    ],
  );
}
