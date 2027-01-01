/// 仅在本机阅读进度保存成功后调用。窗口偏好不可用时仍允许退出。
Future<bool> shouldMinimizeToTray({
  required bool quitting,
  required Future<void> Function() saveBounds,
  required Future<bool> Function() readPreference,
}) async {
  if (quitting) return false;
  try {
    await saveBounds();
  } catch (_) {
    // 窗口位置只影响下次启动，不影响本次关闭方式。
  }
  try {
    return await readPreference();
  } catch (_) {
    // 与首次启动的默认值一致。调用方还会检查托盘是否可用。
    return true;
  }
}
