import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../platform.dart';

/// 只改变绘制效果，手势、快捷键和无障碍操作仍由原控件处理。
class PressFeedback extends StatefulWidget {
  const PressFeedback({
    super.key,
    required this.child,
    this.enabled = true,
    this.scale = .97,
    this.fade = true,
    this.ignoreTopRight = 0,
  });

  final Widget child;
  final bool enabled;
  final double scale;
  final bool fade;
  final double ignoreTopRight;

  @override
  State<PressFeedback> createState() => _PressFeedbackState();
}

class _PressFeedbackState extends State<PressFeedback> {
  int? _pointer;
  Offset _origin = Offset.zero;
  Timer? _minimum;
  bool _pressed = false;
  bool _holding = false;

  void _start() {
    if (!widget.enabled) return;
    _holding = true;
    setState(() => _pressed = true);
    _minimum?.cancel();
    // 快速点按也要能看见反馈，不延后点击回调。
    _minimum = Timer(const Duration(milliseconds: 90), () {
      if (!_holding) _reset();
    });
  }

  void _release() {
    _pointer = null;
    _holding = false;
    if (_minimum?.isActive != true) _reset();
  }

  void _reset() {
    _minimum?.cancel();
    _pointer = null;
    _holding = false;
    if (_pressed) setState(() => _pressed = false);
  }

  @override
  void didUpdateWidget(PressFeedback oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!widget.enabled) _reset();
  }

  @override
  void dispose() {
    _minimum?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    final duration = reduce ? Duration.zero : const Duration(milliseconds: 120);
    return Focus(
      canRequestFocus: false,
      includeSemantics: false,
      onKeyEvent: (_, event) {
        if (event.logicalKey == LogicalKeyboardKey.space ||
            event.logicalKey == LogicalKeyboardKey.enter) {
          if (event is KeyDownEvent) _start();
          if (event is KeyUpEvent) _release();
        }
        return KeyEventResult.ignored;
      },
      onFocusChange: (focused) {
        if (!focused && _pointer == null) _reset();
      },
      child: Listener(
        behavior: HitTestBehavior.translucent,
        onPointerDown: (event) {
          if (!widget.enabled ||
              _pointer != null ||
              event.buttons != kPrimaryButton) {
            return;
          }
          // 封面右上角的取消收藏按钮独立响应。
          final inset = widget.ignoreTopRight;
          if (event.localPosition.dy < inset &&
              event.localPosition.dx >= context.size!.width - inset) {
            return;
          }
          _pointer = event.pointer;
          _origin = event.position;
          _start();
        },
        onPointerMove: (event) {
          if (_pointer == event.pointer &&
              (event.position - _origin).distance > 6) {
            _reset();
          }
        },
        onPointerUp: (event) {
          if (_pointer == event.pointer) _release();
        },
        onPointerCancel: (event) {
          if (_pointer == event.pointer) _reset();
        },
        child: AnimatedOpacity(
          duration: duration,
          opacity: _pressed && (widget.fade || reduce) ? .74 : 1,
          child: AnimatedScale(
            scale: _pressed && !reduce ? widget.scale : 1,
            duration: duration,
            curve: Curves.easeOut,
            child: widget.child,
          ),
        ),
      ),
    );
  }
}

/// 在父级留白内扩展单行控件的触控范围，不改变布局或水平边界。
class ControlHitArea extends SingleChildRenderObjectWidget {
  const ControlHitArea({super.key, required super.child});
  @override
  ControlHitBox createRenderObject(BuildContext context) =>
      ControlHitBox()..mobile = !isDesktopAt(MediaQuery.sizeOf(context).width);
  @override
  void updateRenderObject(BuildContext context, ControlHitBox renderObject) {
    renderObject.mobile = !isDesktopAt(MediaQuery.sizeOf(context).width);
  }
}

class ControlHitBox extends RenderProxyBox {
  bool mobile = false;

  // Column 和 Wrap 会逆序命中子项。扩展区域必须让位于其他子项的布局区域。
  bool _overlapsSibling(Offset position) {
    final group = parent;
    if (group
        is! ContainerRenderObjectMixin<
          RenderBox,
          ContainerBoxParentData<RenderBox>
        >) {
      return false;
    }
    final point = position + (parentData! as BoxParentData).offset;
    for (var box = group.firstChild; box != null; box = group.childAfter(box)) {
      if (box == this) continue;
      final offset = (box.parentData! as BoxParentData).offset;
      if ((offset & box.size).contains(point)) return true;
    }
    return false;
  }

  @override
  bool hitTest(BoxHitTestResult result, {required Offset position}) {
    if (!mobile ||
        size.contains(position) ||
        size.height >= kMinInteractiveDimension) {
      return super.hitTest(result, position: position);
    }
    final area = Rect.fromCenter(
      center: size.center(Offset.zero),
      width: size.width,
      height: kMinInteractiveDimension,
    );
    if (!area.contains(position) || _overlapsSibling(position)) return false;
    return result.addWithPaintOffset(
      offset: Offset(0, position.dy - size.height / 2),
      position: position,
      hitTest: (result, point) => super.hitTest(result, position: point),
    );
  }
}

extension ButtonFeedback on ButtonStyleButton {
  Widget withFeedback() => ControlHitArea(
    child: PressFeedback(enabled: enabled, child: this),
  );
}
