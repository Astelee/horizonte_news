import 'package:flutter/material.dart';
import 'text_case.dart';

/// Menu de seleção padrão (Copiar/Colar...) + um único botão "Aa" que
/// alterna o trecho selecionado: MAIÚSCULAS → minúsculas → Frase.
/// Use em qualquer TextField: contextMenuBuilder: caseContextMenuBuilder
Widget caseContextMenuBuilder(
    BuildContext context, EditableTextState state) {
  final items = List<ContextMenuButtonItem>.from(state.contextMenuButtonItems);
  final value = state.textEditingValue;
  final sel = value.selection;

  if (sel.isValid && !sel.isCollapsed) {
    items.add(ContextMenuButtonItem(
      label: 'Aa',
      onPressed: () {
        final text = value.text;
        final part = text.substring(sel.start, sel.end);
        final hasLetters = RegExp(r'\p{L}', unicode: true).hasMatch(part);
        if (!hasLetters) return;
        final isUpper = part == part.toUpperCase();
        final isLower = part == part.toLowerCase();
        final mode = isUpper
            ? TextCaseMode.lower
            : isLower
                ? TextCaseMode.sentence
                : TextCaseMode.upper;
        final out = TextCase.apply(text, sel.start, sel.end, mode);
        final newEnd =
            (sel.end + out.length - text.length).clamp(sel.start, out.length);
        state.userUpdateTextEditingValue(
          TextEditingValue(
            text: out,
            selection:
                TextSelection(baseOffset: sel.start, extentOffset: newEnd),
          ),
          SelectionChangedCause.toolbar,
        );
        state.hideToolbar();
      },
    ));
  }

  return AdaptiveTextSelectionToolbar.buttonItems(
    anchors: state.contextMenuAnchors,
    buttonItems: items,
  );
}