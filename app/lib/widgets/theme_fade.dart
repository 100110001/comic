import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:material_ui/material_ui.dart';

/// 只响应实际亮度变化。淡出上一帧，不复制导航树或阻塞新页面交互。
class ThemeFade extends StatefulWidget {
  const ThemeFade({super.key, required this.child});

  final Widget child;

  @override
  State<ThemeFade> createState() => _ThemeFadeState();
}

class _ThemeFadeState extends State<ThemeFade> {
  final _boundary = GlobalKey();
  Brightness? _brightness;
  Size? _size;
  ui.Image? _previous;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final brightness = Theme.of(context).brightness;
    final size = MediaQuery.sizeOf(context);
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    final changed = _brightness != null && brightness != _brightness;
    _brightness = brightness;
    final resized = size != _size;
    _size = size;
    if (!changed && !resized && !reduceMotion) return;

    _previous?.dispose();
    _previous = null;
    if (!changed || resized || reduceMotion || size.isEmpty) return;
    final boundary = _boundary.currentContext?.findRenderObject();
    if (boundary is! RenderRepaintBoundary || !boundary.hasSize) return;
    // 大屏临时图像限制在约四百万像素，过渡完成即释放。
    final ratio = math.min(
      MediaQuery.devicePixelRatioOf(context),
      math.sqrt(4000000 / (size.width * size.height)),
    );
    try {
      _previous = boundary.toImageSync(pixelRatio: ratio);
    } catch (_) {
      // 窗口尚未绘制完成或当前渲染器无法截取时，直接显示新主题。
    }
  }

  @override
  void dispose() {
    _previous?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Stack(
    fit: StackFit.expand,
    children: [
      RepaintBoundary(key: _boundary, child: widget.child),
      if (_previous case final image?)
        IgnorePointer(
          child: TweenAnimationBuilder<double>(
            key: ObjectKey(image),
            tween: Tween(begin: 1, end: 0),
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeInOut,
            builder: (_, opacity, child) =>
                Opacity(opacity: opacity, child: child),
            child: RawImage(image: image, fit: BoxFit.fill),
            onEnd: () {
              image.dispose();
              setState(() => _previous = null);
            },
          ),
        ),
    ],
  );
}
