import 'package:comic/providers/personal_library.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:shared_preferences_platform_interface/shared_preferences_platform_interface.dart';

class _Store extends InMemorySharedPreferencesStore {
  _Store() : super.empty();
  bool fail = false;
  @override
  Future<bool> setValue(String type, String key, Object value) async {
    if (fail) return false;
    return super.setValue(type, key, value);
  }
}

void main() {
  test('旧版阅读中和没有状态的作品都归为未读', () {
    const library = PersonalLibrary({
      'book:1': {'state': 'reading'},
    });
    expect(library.status(1), ReadingState.unread);
    expect(library.status(2), ReadingState.unread);
  });

  test('改名写入失败不改变原成员与标识，重试成功且手动未读保留历史', () async {
    SharedPreferences.setMockInitialValues({});
    final original = SharedPreferencesStorePlatform.instance;
    final disk = _Store();
    SharedPreferencesStorePlatform.instance = disk;
    addTearDown(() {
      SharedPreferencesStorePlatform.instance = original;
      SharedPreferences.resetStatic();
    });
    final c = ProviderContainer();
    addTearDown(c.dispose);
    final p = personalProvider('server');
    final store = c.read(p.notifier);
    await store.group('收藏夹', '旧名');
    await store.group('收藏夹', '旧名', toggle: 1);
    final id = c.read(p).requireValue.groupId('收藏夹', '旧名');
    disk.fail = true;
    await expectLater(store.group('收藏夹', '旧名', rename: '新名'), throwsStateError);
    expect(c.read(p).requireValue.groups('收藏夹'), {
      '旧名': [1],
    });
    disk.fail = false;
    await store.group('收藏夹', '旧名', rename: '新名');
    expect(c.read(p).requireValue.groupId('收藏夹', '新名'), id);
    await store.mark(1, ReadingState.done, 11, 1);
    await store.mark(1, ReadingState.unread, 11, 2);
    expect(c.read(p).requireValue.status(1), ReadingState.unread);
    expect(c.read(p).requireValue.history(1).single['count'], 1);
  });
  test('分类独立、重复标记只记一次，重启恢复且服务器隔离', () async {
    SharedPreferences.setMockInitialValues({});
    final c = ProviderContainer();
    final p = personalProvider('a');
    final s = c.read(p.notifier);
    await s.mark(1, ReadingState.done, 12, 2);
    await s.mark(1, ReadingState.done, 12, 2);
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
    expect(restored.status(1), ReadingState.done);
    expect(
      (await d.read(personalProvider('b').future)).status(1),
      ReadingState.unread,
    );
  });
}
