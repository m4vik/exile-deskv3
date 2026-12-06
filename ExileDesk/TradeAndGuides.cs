using System;
using System.IO;
using System.Linq;
using System.Web.Script.Serialization;

partial class ExileDesk {
    static string RiskSummary(decimal buy, decimal sell, decimal quantity, decimal costs, decimal depth) {
        if (buy <= 0 || sell <= 0 || quantity <= 0) return "";
        decimal threshold = buy + costs / quantity;
        string margin = threshold <= sell
            ? String.Format("Запас до безубыточности: {0:P2} от цены продажи.", (sell - threshold) / sell)
            : String.Format("Для безубыточности цена продажи должна вырасти на {0:P2}.", threshold / sell - 1);
        if (depth == 0) return margin + "\nГлубина спроса не указана.";
        decimal filled = Math.Min(depth, quantity);
        return String.Format("{0}\nПо указанной цене можно продать {1} из {2} ({3:P1}). Остаток: {4}.",
            margin, filled, quantity, filled / quantity, quantity - filled);
    }

    public class ImportedGuide {
        public string title {get;set;}
        public string source {get;set;}
        public string[] steps {get;set;}
    }

    static ImportedGuide LoadGuide(string path) {
        var guide = new JavaScriptSerializer().Deserialize<ImportedGuide>(File.ReadAllText(path));
        if (guide == null || String.IsNullOrWhiteSpace(guide.title) || guide.steps == null ||
            guide.steps.Length == 0 || guide.steps.Any(step => String.IsNullOrWhiteSpace(step) || step.Contains("\n") || step.Contains("\r")))
            throw new InvalidDataException("Нужны title и массив steps с отдельной непустой строкой для каждого шага.");
        return guide;
    }
}
