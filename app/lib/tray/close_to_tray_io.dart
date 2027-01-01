import 'dart:ffi';
import 'dart:io';

import 'package:flutter/services.dart';
import 'package:tray_manager/tray_manager.dart' as tray;
import 'package:window_manager/window_manager.dart';

import '../providers/settings_provider.dart';
import 'window_close.dart';

Window? _window;
Window? get desktopWindow => _window;
Future<void> Function()? _beforeWindowClose;

void setBeforeWindowClose(Future<void> Function()? callback) {
  _beforeWindowClose = callback;
}

Future<void> setupCloseToTray() async {
  if (!Platform.isWindows) return;
  const channel = MethodChannel('comic/window');
  final handle = await channel.invokeMethod<int>('getHandle');
  if (handle == null || handle == 0) return;
  final window = Window.createWithNativeWindow(
    Pointer<Void>.fromAddress(handle),
  );
  if (window == null) return;
  _window = window;
  window.titleBarStyle = TitleBarStyle.hidden;
  window.isWindowControlButtonsVisible = false;
  final bounds = await loadWindowBounds();
  if (bounds != null) window.bounds = bounds.toNative();
  final tray = _DesktopTray(window);
  window.addListener(tray.onWindowEvent);
}

/// 托盘及菜单的原生句柄要与主窗口保持相同生命周期。
class _DesktopTray {
  _DesktopTray(this.window) {
    if (icon == null ||
        image == null ||
        menu == null ||
        show == null ||
        quit == null) {
      return;
    }
    show!.addListener((event) {
      if (event is tray.MenuItemClickedEvent) _restore();
    });
    quit!.addListener((event) {
      if (event is tray.MenuItemClickedEvent) {
        _quitting = window.close();
      }
    });
    menu!.addItem(show);
    menu!.addItem(quit);
    icon!.icon = image;
    icon!.setContextMenu(menu);
    icon!.setContextMenuTrigger(tray.ContextMenuTrigger.rightClicked);
    icon!.addListener((event) {
      if (event is tray.TrayIconClickedEvent) _restore();
    });
    icon!.setVisible(true);
  }

  final Window window;
  final icon = tray.TrayIcon.create();
  final image = tray.ImageAsset.fromAsset(
    'windows/runner/resources/app_icon.ico',
  );
  final menu = tray.Menu.create();
  final show = tray.MenuItem.createWithLabelAndType(
    '显示主窗口',
    tray.MenuItemType.normal,
  );
  final quit = tray.MenuItem.createWithLabelAndType(
    '退出',
    tray.MenuItemType.normal,
  );
  bool _quitting = false;

  void _restore() {
    window.show();
    if (window.isMinimized) window.restore();
    window.focus();
  }

  Future<void> onWindowEvent(WindowEvent event) async {
    if (event is! WindowCloseRequestedEvent) return;
    final decision = event.request.defer();
    if (decision == null) return;
    try {
      await _beforeWindowClose?.call();
      final minimize = await shouldMinimizeToTray(
        quitting: _quitting,
        saveBounds: () async {
          // 最小化时的坐标是系统占位值，不能用于下次启动。
          if (!window.isMinimized) {
            await saveWindowBounds(window.bounds.toRect());
          }
        },
        readPreference: loadCloseToTray,
      );
      if (!_quitting && minimize && (icon?.isVisible() ?? false)) {
        decision.cancel();
        window.hide();
      } else {
        icon?.setVisible(false);
        decision.accept();
      }
    } catch (_) {
      // 断点落盘失败必须保留阅读器，并允许从托盘恢复后重试。
      decision.cancel();
      _restore();
    } finally {
      _quitting = false;
      decision.dispose();
    }
  }
}
