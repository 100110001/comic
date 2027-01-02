import '../theme.dart';
import '../platform.dart';
import 'press_feedback.dart';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

/// 章内进度；输入框与滑杆共用页码范围，不创建会截获 Esc 的路由。
class ReaderProgressBar extends StatefulWidget {
  final String chapterTitle;
  final String? bookProgress;
  final int currentPage;
  final int totalPages;
  final ValueChanged<int> onSeek;
  final VoidCallback? onPreviousChapter;
  final VoidCallback? onNextChapter;
  const ReaderProgressBar({
    super.key,
    required this.chapterTitle,
    this.bookProgress,
    required this.currentPage,
    required this.totalPages,
    required this.onSeek,
    this.onPreviousChapter,
    this.onNextChapter,
  });
  @override
  State<ReaderProgressBar> createState() => _ReaderProgressBarState();
}

class _ReaderProgressBarState extends State<ReaderProgressBar> {
  final _controller = TextEditingController();
  final _focus = FocusNode();
  String? _error;
  @override
  void initState() {
    super.initState();
    _controller.text = '${widget.totalPages == 0 ? 0 : widget.currentPage + 1}';
  }

  @override
  void didUpdateWidget(covariant ReaderProgressBar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.currentPage != widget.currentPage ||
        oldWidget.totalPages != widget.totalPages ||
        oldWidget.chapterTitle != widget.chapterTitle) {
      _controller.text =
          '${widget.totalPages == 0 ? 0 : widget.currentPage + 1}';
      _error = null;
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _seek() {
    final value = int.tryParse(_controller.text);
    if (value == null || value < 1 || value > widget.totalPages) {
      setState(() => _error = '请输入 1–${widget.totalPages}');
      return;
    }
    setState(() => _error = null);
    _focus.unfocus();
    widget.onSeek(value - 1);
  }

  @override
  Widget build(BuildContext context) {
    final max = widget.totalPages > 1 ? widget.totalPages - 1 : 0;
    final theme = Theme.of(context);
    final font = MediaQuery.textScalerOf(context).scale(14);
    final c = context.appColors;
    final multiple =
        widget.onPreviousChapter != null || widget.onNextChapter != null;
    final info = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          widget.chapterTitle,
          maxLines: 2,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.bodyMedium?.copyWith(
            fontWeight: FontWeight.w500,
          ),
        ),
        if (widget.bookProgress != null)
          Text(widget.bookProgress!, style: theme.textTheme.bodySmall),
      ],
    );
    final digits = widget.totalPages.toString().length;
    final inputWidth = (font * digits.clamp(3, 6) + 4).clamp(
      isDesktopAt(MediaQuery.sizeOf(context).width)
          ? ControlSize.height
          : kMinInteractiveDimension,
      double.infinity,
    );
    final pages = ControlHitArea(
      child: ListenableBuilder(
        listenable: _focus,
        builder: (context, child) => DecoratedBox(
          decoration: BoxDecoration(
            color: c.surface2,
            borderRadius: BorderRadius.circular(kRadiusButton),
            border: Border.all(color: _focus.hasFocus ? c.accent : c.border),
          ),
          child: child,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            SizedBox(
              width: inputWidth,
              child: TextField(
                key: const ValueKey('reader-page-input'),
                controller: _controller,
                focusNode: _focus,
                enabled: widget.totalPages > 0,
                textAlign: TextAlign.center,
                textAlignVertical: TextAlignVertical.center,
                style: theme.textTheme.labelMedium,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: InputDecoration(
                  constraints: ControlSize.inputConstraints(context, 14),
                  visualDensity: VisualDensity.standard,
                  hintText: '页码',
                  semanticCounterText: '当前页码',
                  isDense: true,
                  filled: false,
                  border: InputBorder.none,
                  enabledBorder: InputBorder.none,
                  focusedBorder: InputBorder.none,
                  contentPadding: const EdgeInsets.symmetric(
                    vertical: AppSpacing.xxs,
                  ),
                ),
                onSubmitted: (_) => _seek(),
              ),
            ),
            Flexible(
              child: Text(
                '/ ${widget.totalPages}',
                style: theme.textTheme.bodySmall,
              ),
            ),
            IconButton(
              style: ControlSize.inlineIcon(context),
              tooltip: '跳转到页码',
              onPressed: widget.totalPages > 0 ? _seek : null,
              icon: const Icon(Icons.arrow_forward),
            ),
          ],
        ),
      ),
    );
    return LayoutBuilder(
      builder: (context, box) {
        final stack = box.maxWidth < inputWidth + font * (digits + 8) + 64;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (stack) ...[
              info,
              const SizedBox(height: AppSpacing.xs),
              Align(alignment: Alignment.centerRight, child: pages),
            ] else
              Row(
                children: [
                  Expanded(child: info),
                  const SizedBox(width: AppSpacing.sm),
                  pages,
                ],
              ),
            if (_error != null)
              Text(
                _error!,
                textAlign: TextAlign.end,
                style: theme.textTheme.bodySmall?.copyWith(
                  color: theme.colorScheme.error,
                ),
              ),
            Row(
              children: [
                if (multiple)
                  IconButton(
                    tooltip: '上一章',
                    onPressed: widget.onPreviousChapter,
                    icon: const Icon(Icons.chevron_left),
                  ),
                Expanded(
                  child: SizedBox(
                    height:
                        theme.materialTapTargetSize ==
                            MaterialTapTargetSize.padded
                        ? kMinInteractiveDimension
                        : ControlSize.height,
                    child: Slider(
                      padding: const EdgeInsets.symmetric(horizontal: 6),
                      value: widget.currentPage.clamp(0, max).toDouble(),
                      max: max > 0 ? max.toDouble() : 1,
                      onChanged: max > 0
                          ? (value) => widget.onSeek(value.round())
                          : null,
                    ),
                  ),
                ),
                if (multiple)
                  IconButton(
                    tooltip: '下一章',
                    onPressed: widget.onNextChapter,
                    icon: const Icon(Icons.chevron_right),
                  ),
              ],
            ),
          ],
        );
      },
    );
  }
}
