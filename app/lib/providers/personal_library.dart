import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../services/preference_writes.dart';

typedef Notes = Map<String, dynamic>;

enum ReadingState {
  unread('未读'),
  reading('阅读中'),
  done('已读');

  const ReadingState(this.label);
  final String label;
}

class PersonalLibrary {
  final Notes _data;
  const PersonalLibrary([this._data = const {}]);
  Notes book(int id) => _data['book:$id'] as Notes? ?? const {};
  ReadingState status(int id, {bool started = false}) {
    final name = book(id)['state'];
    return ReadingState.values.where((s) => s.name == name).firstOrNull ??
        (started ? ReadingState.reading : ReadingState.unread);
  }

  String groupId(String kind, String name) =>
      _data['ids:$kind']?[name] as String? ?? 'legacy:$name';
  Map<String, List<int>> groups(String kind) => Map<String, dynamic>.from(
    _data[kind] ?? {},
  ).map((k, v) => MapEntry(k, List<int>.from(v)));
  List<String> memberships(int id, String kind) => [
    for (final e in groups(kind).entries)
      if (e.value.contains(id)) e.key,
  ];
  List<Notes> history(int id) => List<Notes>.from(book(id)['history'] ?? []);
}

final personalProvider =
    AsyncNotifierProvider.family<PersonalStore, PersonalLibrary, String>(
      PersonalStore.new,
      retry: (_, _) => null,
    );

class PersonalStore extends AsyncNotifier<PersonalLibrary> {
  PersonalStore(this.server);
  final String server;
  String get _key => 'comic.personal.v1:$server';
  Future<void> _tail = Future.value();
  @override
  Future<PersonalLibrary> build() async {
    final raw = (await SharedPreferences.getInstance()).getString(_key);
    return PersonalLibrary(raw == null ? {} : jsonDecode(raw) as Notes);
  }

  Future<void> _change(bool Function(Notes data) update) {
    final next = _tail.then((_) async {
      final previous = await future;
      final copy = {...previous._data};
      if (!update(copy)) return;
      final prefs = await SharedPreferences.getInstance();
      if (!await writePreference(
        prefs,
        () => prefs.setString(_key, jsonEncode(copy)),
      )) {
        throw StateError('保存失败');
      }
      if (ref.mounted) state = AsyncData(PersonalLibrary(copy));
    });
    _tail = next.catchError((_) {});
    return next;
  }

  Future<void> updateBook(int id, bool Function(Notes) change) =>
      _change((data) {
        final book = {...PersonalLibrary(data).book(id)};
        if (!change(book)) return false;
        data['book:$id'] = book;
        return true;
      });
  Future<void> observe(Map<int, int> counts) => _change((data) {
    var changed = false;
    for (final e in counts.entries) {
      final book = PersonalLibrary(data).book(e.key);
      if (book['seen'] == null) {
        data['book:${e.key}'] = {...book, 'seen': e.value};
        changed = true;
      }
    }
    return changed;
  });
  Future<void> start(int id) => updateBook(id, (book) {
    if (book['state'] != null && book['state'] != 'unread') return false;
    book['state'] = 'reading';
    return true;
  });
  Future<void> mark(
    int id,
    ReadingState status,
    int? chapter,
    int chapterCount,
  ) => updateBook(id, (book) {
    if (book['state'] == status.name &&
        (status != ReadingState.done || book['seen'] == chapterCount)) {
      return false;
    }
    book['state'] = status.name;
    if (status == ReadingState.done) {
      book['seen'] = chapterCount;
      book['history'] = [
        {
          'time': DateTime.now().toUtc().toIso8601String(),
          'chapter': chapter,
          'count': chapterCount,
        },
        ...List<Notes>.from(book['history'] ?? []),
      ];
    }
    return true;
  });
  Future<void> group(
    String kind,
    String name, {
    String? rename,
    int? toggle,
    bool delete = false,
  }) => _change((data) {
    final library = PersonalLibrary(data);
    final groups = library.groups(kind);
    final ids = Map<String, String>.from(data['ids:$kind'] ?? {});
    final target = (rename ?? name).trim();
    if (target.isEmpty || target.runes.length > 40) {
      throw const FormatException('名称需为 1 到 40 字');
    }
    if (delete) {
      groups.remove(name);
      ids.remove(name);
    } else if (toggle != null) {
      final members = groups[name];
      if (members == null) throw StateError('分类已变化');
      if (!members.remove(toggle)) members.add(toggle);
    } else {
      if (groups.containsKey(target)) throw const FormatException('名称已存在');
      if (rename != null) {
        if (!groups.containsKey(name)) throw StateError('分类已变化');
        ids[target] = library.groupId(kind, name);
        ids.remove(name);
        groups[target] = groups.remove(name)!;
      } else {
        final serial = (data['groupSerial'] as int? ?? 0) + 1;
        data['groupSerial'] = serial;
        ids[target] = 'group:$serial';
        groups[target] = <int>[];
      }
    }
    data['ids:$kind'] = ids;
    data[kind] = groups;
    return true;
  });
}
