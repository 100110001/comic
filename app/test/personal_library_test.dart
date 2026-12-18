import 'package:comic/providers/personal_library.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  test('分类独立、重读保留完成记录，重启恢复且服务器隔离', () async {
    SharedPreferences.setMockInitialValues({});
    final c = ProviderContainer();
    final p = personalProvider('a');
    final s = c.read(p.notifier);
    await s.start(1);
    await s.mark(1, ReadingState.done, 12, 2);
    await s.mark(1, ReadingState.done, 12, 2);
    await s.mark(1, ReadingState.reading, 12, 2);
    for (final k in ['标签', '收藏夹']) {
      await s.group(k, '精选');
      await s.group(k, '精选', toggle: 1);
      await expectLater(s.group(k, '精选'), throwsFormatException);
    }
    for (final kind in ['标签', '收藏夹']) {
      await s.group(kind, '连载');
      await s.group(kind, '连载', toggle: 1);
      expect(c.read(p).requireValue.memberships(1, kind), ['精选', '连载']);
      await s.group(kind, '连载', toggle: 1);
      await s.group(kind, '连载', delete: true);
    }
    await s.group('标签', '精选', delete: true);
    await s.group('收藏夹', '精选', rename: '新名');
    c.dispose();
    final d = ProviderContainer();
    addTearDown(d.dispose);
    final restored = await d.read(p.future);
    expect(restored.groups('标签'), isEmpty);
    expect(restored.groups('收藏夹')['新名'], [1]);
    expect(restored.history(1), hasLength(1));
    expect(restored.status(1), ReadingState.reading);
    expect(
      (await d.read(personalProvider('b').future)).status(1),
      ReadingState.unread,
    );
  });
}
