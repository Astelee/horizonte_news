import 'package:flutter/material.dart';
import 'text_case.dart';

/// Alterna o trecho selecionado: MAIÚSCULAS → minúsculas → Frase.
/// Retorna o novo valor, ou null se não houver seleção com letras.
TextEditingValue? cycleCaseValue(TextEditingValue value) {
  final sel = value.selection;
  if (!sel.isValid || sel.isCollapsed) return null;
  final text = value.text;
  final part = text.substring(sel.start, sel.end);
  if (!RegExp(r'\p{L}', unicode: true).hasMatch(part)) return null;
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
  return TextEditingValue(
    text: out,
    selection: TextSelection(baseOffset: sel.start, extentOffset: newEnd),
  );
}

/// Menu de seleção padrão (Copiar/Colar...) + botão "Aa".
/// Use em qualquer TextField: contextMenuBuilder: caseContextMenuBuilder
Widget caseContextMenuBuilder(
    BuildContext context, EditableTextState state) {
  final items = List<ContextMenuButtonItem>.from(state.contextMenuButtonItems);
  final sel = state.textEditingValue.selection;

  if (sel.isValid && !sel.isCollapsed) {
    items.add(ContextMenuButtonItem(
      label: 'Aa',
      onPressed: () {
        final next = cycleCaseValue(state.textEditingValue);
        if (next == null) return;
        state.userUpdateTextEditingValue(next, SelectionChangedCause.toolbar);
        state.hideToolbar();
      },
    ));
  }

  return AdaptiveTextSelectionToolbar.buttonItems(
    anchors: state.contextMenuAnchors,
    buttonItems: items,
  );
}