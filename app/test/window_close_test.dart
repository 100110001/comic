import 'package:comic/tray/window_close.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('托盘明确退出时不依赖窗口偏好', () async {
    var accessed = false;
    final minimize = await shouldMinimizeToTray(
      quitting: true,
      saveBounds: () async {
        accessed = true;
      },
      readPreference: () async {
        accessed = true;
        return true;
      },
    );
    expect(accessed, isFalse);
    expect(minimize, isFalse);
  });

  test('窗口位置写入异常不影响关闭方式', () async {
    for (final enabled in [true, false]) {
      final minimize = await shouldMinimizeToTray(
        quitting: false,
        saveBounds: () async => throw StateError('位置保存失败'),
        readPreference: () async => enabled,
      );
      expect(minimize, enabled);
    }
  });

  test('关闭偏好读取异常时按默认设置使用托盘', () async {
    final minimize = await shouldMinimizeToTray(
      quitting: false,
      saveBounds: () async {},
      readPreference: () async => throw StateError('偏好读取失败'),
    );
    expect(minimize, isTrue);
  });
}
