import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/comics_providers.dart';
import '../providers/search_history_provider.dart';
import '../providers/server_provider.dart';
import '../utils/user_error.dart';

/// 每个页面持有独立会话，历史回填、翻页重试和切换服务器采用相同规则。
mixin ComicSearchState<T extends ConsumerStatefulWidget> on ConsumerState<T> {
  final searchController = TextEditingController();
  final resultsScroll = ScrollController();
  final searchResults = searchSessionProvider(Object());
  String _keyword = '';
  String get submittedKeyword => _keyword;

  @override
  void initState() {
    super.initState();
    ref.listenManual(serverSessionProvider, (_, _) {
      searchController.clear();
      setState(() => _keyword = '');
    });
    resultsScroll.addListener(() {
      if (resultsScroll.position.extentAfter <= 200) _loadMore();
    });
  }

  @override
  void dispose() {
    resultsScroll.dispose();
    searchController.dispose();
    super.dispose();
  }

  void initializeSearch(String? keyword) {
    final initial = keyword?.trim() ?? '';
    if (initial.isEmpty) return;
    _keyword = initial;
    searchController.text = initial;
    final generation = ref.read(serverSessionProvider).generation;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted && ref.read(serverSessionProvider).generation == generation) {
        submitSearch(initial);
      }
    });
  }

  void chooseKeyword(String keyword) {
    if (!mounted) return;
    searchController.value = TextEditingValue(
      text: keyword,
      selection: TextSelection.collapsed(offset: keyword.length),
    );
    submitSearch(keyword);
  }

  Future<void> submitSearch(String keyword, {bool remember = true}) async {
    final word = keyword.trim();
    if (word != _keyword && resultsScroll.hasClients) {
      resultsScroll.jumpTo(0);
    }
    setState(() => _keyword = word);
    if (remember && word.isNotEmpty) {
      final source = ref.read(serverSessionProvider).url;
      unawaited(
        ref
            .read(searchHistoryStoreProvider.notifier)
            .remember(source, word)
            .catchError((Object error) {
              if (mounted) showRequestError(error, '搜索历史保存失败，搜索仍可继续');
            }),
      );
    }
    try {
      await ref.read(searchResults.notifier).search(word);
    } catch (error) {
      if (mounted) showRequestError(error, searchFailureMessage);
    }
  }

  String get searchFailureMessage => '搜索失败，请重试';

  Future<void> loadNextPage() => ref.read(searchResults.notifier).loadMore();

  Future<void> _loadMore() async {
    try {
      await loadNextPage();
    } catch (error) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(userMessageFor(error, fallback: '加载更多失败，请重试')),
          action: SnackBarAction(label: '重试', onPressed: _loadMore),
        ),
      );
    }
  }

  void showRequestError(Object error, String fallback) {
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(userMessageFor(error, fallback: fallback))),
    );
  }
}
