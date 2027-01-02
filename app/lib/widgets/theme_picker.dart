import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../theme.dart';
import 'press_feedback.dart';

class ThemePicker extends StatelessWidget {
  const ThemePicker({super.key, required this.value, required this.onChanged});

  final ThemeMode value;
  final ValueChanged<ThemeMode> onChanged;
  static const _labels = {
    ThemeMode.system: '跟随系统',
    ThemeMode.light: '浅色',
    ThemeMode.dark: '深色',
  };

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final gap = (box.maxWidth * .03).clamp(10.0, 18.0);
      final width = (box.maxWidth - gap * 2) / 3;
      return Semantics(
        label: '主题模式',
        child: GestureDetector(
          onHorizontalDragEnd: (event) {
            final index = ((event.localPosition.dx + gap / 2) / (width + gap))
                .floor()
                .clamp(0, 2);
            onChanged(_labels.keys.elementAt(index));
          },
          child: Row(
            spacing: gap,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final entry in _labels.entries)
                Expanded(
                  child: _item(
                    context,
                    entry.key,
                    entry.value,
                    math.min(width / 2, 88),
                  ),
                ),
            ],
          ),
        ),
      );
    },
  );

  Widget _item(
    BuildContext context,
    ThemeMode mode,
    String label,
    double height,
  ) {
    final selected = mode == value;
    final c = context.appColors;
    return Semantics(
      button: true,
      selected: selected,
      child: InkWell(
        borderRadius: BorderRadius.circular(kRadiusCard),
        onTap: () => onChanged(mode),
        child: Column(
          spacing: 8,
          children: [
            PressFeedback(
              fade: false,
              child: Container(
                height: height,
                width: double.infinity,
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(kRadiusCard),
                  boxShadow: selected
                      ? [
                          BoxShadow(color: c.text1, spreadRadius: 4),
                          BoxShadow(color: c.bg, spreadRadius: 2),
                        ]
                      : null,
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(kRadiusCard),
                  child: CustomPaint(
                    painter: _Landscape(mode),
                    child: selected
                        ? Align(
                            alignment: Alignment.bottomRight,
                            child: Padding(
                              padding: const EdgeInsets.all(6),
                              child: CircleAvatar(
                                radius: 10,
                                backgroundColor: c.text1,
                                child: Icon(Icons.check, size: 16, color: c.bg),
                              ),
                            ),
                          )
                        : null,
                  ),
                ),
              ),
            ),
            Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 14,
                fontWeight: selected ? FontWeight.w600 : FontWeight.w400,
                color: selected ? c.text1 : c.text2,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 两种主题共用 160 × 72 的山景坐标，跟随系统时各绘制半幅。
class _Landscape extends CustomPainter {
  const _Landscape(this.mode);
  final ThemeMode mode;

  @override
  void paint(Canvas canvas, Size size) {
    final scale = math.max(size.width / 160, size.height / 72);
    canvas.translate(
      (size.width - 160 * scale) / 2,
      (size.height - 72 * scale) / 2,
    );
    canvas.scale(scale);
    if (mode != ThemeMode.dark) _draw(canvas, false);
    if (mode == ThemeMode.system) {
      canvas.clipRect(const Rect.fromLTWH(80, 0, 80, 72));
    }
    if (mode != ThemeMode.light) _draw(canvas, true);
  }

  void _draw(Canvas canvas, bool dark) {
    final paint = Paint();
    void layer(int day, int night, List<Offset> points) {
      canvas.drawPath(
        Path()..addPolygon(points, true),
        paint..color = Color(dark ? night : day),
      );
    }

    canvas.drawRect(
      const Rect.fromLTWH(0, 0, 160, 72),
      paint..color = Color(dark ? 0xff272e40 : 0xffe3e9f1),
    );
    if (dark) {
      paint.color = const Color(0xffeef2fb);
      canvas.drawPath(
        Path()
          ..moveTo(124, 11)
          ..arcToPoint(
            const Offset(134, 24),
            radius: const Radius.circular(10),
            largeArc: true,
            clockwise: false,
          )
          ..arcToPoint(
            const Offset(124, 11),
            radius: const Radius.circular(11),
          ),
        paint,
      );
      for (final (x, y, r) in const [
        (97, 17, 2),
        (74, 9, 1),
        (140, 33, 1),
        (109, 30, 1),
        (38, 16, 2),
        (20, 30, 1),
      ]) {
        canvas.drawRect(
          Rect.fromLTWH(x.toDouble(), y.toDouble(), r.toDouble(), r.toDouble()),
          paint,
        );
      }
    } else {
      canvas.drawCircle(const Offset(39, 22), 10, paint..color = Colors.white);
    }
    layer(0xffbcc9d8, 0xff48546c, const [
      Offset(0, 45),
      Offset(22, 32),
      Offset(45, 44),
      Offset(79, 16),
      Offset(88, 24),
      Offset(92, 23),
      Offset(118, 45),
      Offset(141, 34),
      Offset(160, 43),
      Offset(160, 72),
      Offset(0, 72),
    ]);
    layer(0xffffffff, 0xff818ba1, const [
      Offset(60, 32),
      Offset(79, 16),
      Offset(88, 24),
      Offset(92, 23),
      Offset(105, 34),
      Offset(92, 28),
      Offset(86, 30),
      Offset(79, 24),
      Offset(72, 30),
      Offset(70, 28),
    ]);
    layer(0xff94a5ba, 0xff333d51, const [
      Offset(0, 40),
      Offset(25, 50),
      Offset(44, 43),
      Offset(91, 61),
      Offset(132, 42),
      Offset(143, 44),
      Offset(160, 36),
      Offset(160, 72),
      Offset(0, 72),
    ]);
    layer(0xff66788e, 0xff161d2b, const [
      Offset(0, 48),
      Offset(38, 59),
      Offset(70, 51),
      Offset(112, 63),
      Offset(160, 48),
      Offset(160, 72),
      Offset(0, 72),
    ]);
  }

  @override
  bool shouldRepaint(_Landscape oldDelegate) => oldDelegate.mode != mode;
}
