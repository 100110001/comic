import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/settings_provider.dart';
import 'choice_strip.dart';
import '../platform.dart';
import '../theme.dart';

extension ReaderCanvasColor on ReaderBackground {
  Color resolve(BuildContext context) => switch (this) {
    ReaderBackground.theme => context.appColors.readerBg,
    ReaderBackground.dark => Colors.black,
    ReaderBackground.gray => const Color(0xff35383d),
    ReaderBackground.paper => const Color(0xffeee8da),
  };
}

/// 两处入口共用选项与保存路径，compact 只改变排版。
class ReaderSettingsControls extends ConsumerStatefulWidget {
  const ReaderSettingsControls({
    super.key,
    this.compact = false,
    this.zoomControls,
  });
  final bool compact;
  final Widget? zoomControls;

  @override
  ConsumerState<ReaderSettingsControls> createState() =>
      _ReaderSettingsControlsState();
}

class _ReaderSettingsControlsState
    extends ConsumerState<ReaderSettingsControls> {
  bool _saving = false;

  Future<void> _save(Future<void> Function() operation) async {
    setState(() => _saving = true);
    try {
      await operation();
    } catch (_) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(const SnackBar(content: Text('阅读设置保存失败，请重试')));
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  void _update(ReaderPreferences Function(ReaderPreferences) change) =>
      _save(() => ref.read(readerPreferencesProvider.notifier).update(change));

  @override
  Widget build(BuildContext context) {
    final prefs = ref.watch<ReaderPreferences>(readerPreferencesProvider);
    final desktop = isDesktopAt(MediaQuery.sizeOf(context).width);
    final continuous =
        prefs.effectiveMode(desktop: desktop) == ReaderMode.continuous;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _row(
          '阅读模式',
          _choices(
            readerModeLabels,
            [
              desktop
                  ? Icons.desktop_windows_outlined
                  : Icons.smartphone_outlined,
              Icons.crop_portrait,
              Icons.menu_book_outlined,
              Icons.view_day_outlined,
            ],
            prefs.mode,
            (value) => _update((p) => p.copyWith(mode: value)),
          ),
        ),
        if (continuous && widget.zoomControls != null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: widget.zoomControls,
          ),
        if (!continuous) ...[
          _row(
            '翻页方向',
            _choices(
              readingDirectionLabels,
              const [Icons.arrow_forward, Icons.arrow_back],
              prefs.direction,
              (value) => _update((p) => p.copyWith(direction: value)),
            ),
          ),
          _row(
            '页面适配',
            _choices(
              readerFitLabels,
              const [
                Icons.fit_screen_outlined,
                Icons.swap_horiz,
                Icons.aspect_ratio,
              ],
              prefs.fit,
              (value) => _update((p) => p.copyWith(fit: value)),
            ),
          ),
        ],
        _row(
          '阅读背景',
          ChoiceStrip<ReaderBackground>(
            labels: readerBackgroundLabels,
            value: prefs.background,
            onChanged: _saving
                ? null
                : (value) => _update((p) => p.copyWith(background: value)),
            iconBuilder: (value) => Container(
              width: ControlSize.icon,
              height: ControlSize.icon,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                border: Border.all(
                  color: context.appColors.text2.withValues(alpha: .65),
                ),
                color: value.resolve(context),
                gradient: value == ReaderBackground.theme
                    ? const LinearGradient(
                        begin: Alignment(-1, -.4),
                        end: Alignment(1, .4),
                        colors: [Colors.white, Color(0xff353539)],
                        stops: [.5, .5],
                      )
                    : null,
              ),
            ),
          ),
        ),
      ],
    );
  }

  Widget _row(String title, Widget control) => Padding(
    padding: EdgeInsets.symmetric(vertical: widget.compact ? 6 : 8),
    child: ChoiceRow(title, control),
  );
  Widget _choices<T>(
    Map<T, String> labels,
    List<IconData> icons,
    T selected,
    ValueChanged<T> onChanged,
  ) => ChoiceStrip(
    labels: labels,
    icons: icons,
    value: selected,
    onChanged: _saving ? null : onChanged,
  );
}
