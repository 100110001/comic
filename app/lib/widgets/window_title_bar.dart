import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:window_manager/window_manager.dart';

import '../theme.dart';
import '../tray/close_to_tray.dart';

/// Windows 在标题栏显示，其余桌面布局放在侧栏顶部。
class ComicBrand extends StatelessWidget {
  const ComicBrand({super.key});

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Image.asset(
          'web/icons/Icon-192.png',
          width: 20,
          height: 20,
          excludeFromSemantics: true,
        ),
        const SizedBox(width: AppSpacing.xs),
        Text('Comic', style: Theme.of(context).textTheme.labelMedium),
      ],
    ),
  );
}

/// 自定义窗口标题栏（仅 Windows 桌面）：拖拽区 + 最小化/最大化/关闭。
class WindowTitleBar extends StatefulWidget {
  const WindowTitleBar({super.key});

  @override
  State<WindowTitleBar> createState() => _WindowTitleBarState();
}

class _WindowTitleBarState extends State<WindowTitleBar> {
  final _window = desktopWindow;
  ListenerId? _listener;

  @override
  void initState() {
    super.initState();
    _listener = _window?.addListener((event) {
      if (mounted &&
          (event is WindowMaximizedEvent ||
              event is WindowRestoredEvent ||
              event is WindowEnteredFullScreenEvent ||
              event is WindowExitedFullScreenEvent)) {
        setState(() {});
      }
    });
  }

  @override
  void dispose() {
    final listener = _listener;
    if (listener != null) _window?.removeListener(listener);
    super.dispose();
  }

  bool get _maximized => _window?.isMaximized ?? false;

  void _minimize() => _window?.minimize();

  void _toggleMaximize() {
    if (_maximized) {
      _window?.unmaximize();
    } else {
      _window?.maximize();
    }
  }

  void _close() => _window?.close();

  @override
  Widget build(BuildContext context) {
    if (_window?.isFullScreen ?? false) return const SizedBox.shrink();
    final c = context.appColors;
    return Material(
      color: c.navBg,
      child: SizedBox(
        height: 32,
        child: Row(
          children: [
            Expanded(
              child: MouseRegion(
                cursor: SystemMouseCursors.basic,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onDoubleTap: _toggleMaximize,
                  onPanStart: (_) => _window?.startDragging(),
                  child: const SizedBox.expand(
                    child: Padding(
                      padding: EdgeInsets.only(left: kReleaseMode ? 16 : 64),
                      child: ComicBrand(),
                    ),
                  ),
                ),
              ),
            ),
            _TitleBarButton(icon: Icons.remove, onTap: _minimize),
            _TitleBarButton(
              icon: _maximized ? Icons.filter_none : Icons.crop_square,
              onTap: _toggleMaximize,
            ),
            _TitleBarButton(icon: Icons.close, onTap: _close, danger: true),
          ],
        ),
      ),
    );
  }
}

class _TitleBarButton extends StatefulWidget {
  final IconData icon;
  final VoidCallback onTap;
  final bool danger;

  const _TitleBarButton({
    required this.icon,
    required this.onTap,
    this.danger = false,
  });

  @override
  State<_TitleBarButton> createState() => _TitleBarButtonState();
}

class _TitleBarButtonState extends State<_TitleBarButton> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final c = context.appColors;
    // 三个按钮平时颜色一致；关闭按钮 hover 红底时图标切白色。
    final iconColor = widget.danger
        ? (_hovered ? Colors.white : c.text2)
        : (_hovered ? c.text1 : c.text2);
    return MouseRegion(
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) {
        setState(() {
          _hovered = false;
          _pressed = false;
        });
      },
      child: InkWell(
        hoverColor: widget.danger ? const Color(0xFFe81123) : c.surface2,
        onTap: widget.onTap,
        child: Listener(
          onPointerDown: (_) => setState(() => _pressed = true),
          onPointerUp: (_) => setState(() => _pressed = false),
          onPointerCancel: (_) => setState(() => _pressed = false),
          child: AnimatedScale(
            scale: _pressed ? 0.92 : 1.0,
            duration: const Duration(milliseconds: 100),
            curve: Curves.easeOut,
            child: SizedBox(
              width: 46,
              height: 32,
              child: Icon(widget.icon, size: 16, color: iconColor),
            ),
          ),
        ),
      ),
    );
  }
}
