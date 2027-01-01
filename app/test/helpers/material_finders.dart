import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

/// 全文提示不重复朗读，直接断言 Material 组件上配置的文本。
Finder materialTooltip(String message) => find.byWidgetPredicate(
  (widget) => widget is Tooltip && widget.message == message,
);

/// 桌面隐藏悬停提示时仍须为按钮保留名称。
Finder iconButtonWithTooltip(String label) => find.byWidgetPredicate(
  (widget) => widget is IconButton && widget.tooltip == label,
);
