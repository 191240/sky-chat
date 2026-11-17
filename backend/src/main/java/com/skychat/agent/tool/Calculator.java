package com.skychat.agent.tool;

/**
 * 手写四则运算解析器（递归下降）。
 * 相比直接调用脚本引擎更安全：只接受数字、运算符、括号和小数点，
 * 不存在表达式注入执行任意代码的风险。
 *
 * 文法：
 * expression := term (('+' | '-') term)*
 * term       := factor (('*' | '/') factor)*
 * factor     := ('+' | '-')? (number | '(' expression ')')
 */
public final class Calculator {

    private final String expr;
    private int pos;

    private Calculator(String expr) {
        this.expr = expr;
        this.pos = 0;
    }

    public static double evaluate(String expression) {
        if (expression == null || expression.isBlank()) {
            throw new IllegalArgumentException("expression 不能为空");
        }
        Calculator parser = new Calculator(expression);
        double value = parser.parseExpression();
        parser.skipSpaces();
        if (parser.pos != parser.expr.length()) {
            throw new IllegalArgumentException("表达式存在无法解析的内容: " + parser.expr.substring(parser.pos));
        }
        return value;
    }

    private double parseExpression() {
        double value = parseTerm();
        while (true) {
            skipSpaces();
            if (peek() == '+') {
                pos++;
                value += parseTerm();
            } else if (peek() == '-') {
                pos++;
                value -= parseTerm();
            } else {
                return value;
            }
        }
    }

    private double parseTerm() {
        double value = parseFactor();
        while (true) {
            skipSpaces();
            if (peek() == '*') {
                pos++;
                value *= parseFactor();
            } else if (peek() == '/') {
                pos++;
                double divisor = parseFactor();
                if (divisor == 0.0) {
                    throw new ArithmeticException("除数不能为 0");
                }
                value /= divisor;
            } else {
                return value;
            }
        }
    }

    private double parseFactor() {
        skipSpaces();
        char c = peek();
        if (c == '+') {
            pos++;
            return parseFactor();
        }
        if (c == '-') {
            pos++;
            return -parseFactor();
        }
        if (c == '(') {
            pos++;
            double value = parseExpression();
            skipSpaces();
            if (peek() != ')') {
                throw new IllegalArgumentException("括号不匹配，缺少 )");
            }
            pos++;
            return value;
        }
        return parseNumber();
    }

    private double parseNumber() {
        skipSpaces();
        int start = pos;
        boolean hasDigit = false;

        while (pos < expr.length() && Character.isDigit(expr.charAt(pos))) {
            pos++;
            hasDigit = true;
        }
        if (pos < expr.length() && expr.charAt(pos) == '.') {
            pos++;
            while (pos < expr.length() && Character.isDigit(expr.charAt(pos))) {
                pos++;
                hasDigit = true;
            }
        }

        if (!hasDigit) {
            throw new IllegalArgumentException("第 " + (start + 1) + " 个字符处缺少数字");
        }
        return Double.parseDouble(expr.substring(start, pos));
    }

    private char peek() {
        return pos < expr.length() ? expr.charAt(pos) : '\0';
    }

    private void skipSpaces() {
        while (pos < expr.length() && Character.isWhitespace(expr.charAt(pos))) {
            pos++;
        }
    }
}
