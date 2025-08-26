public with sharing class ProductFilterController {

    // 全ての大項目を取得するメソッド
    @AuraEnabled(cacheable=true)
    public static List<String> getMajorCategories() {
        List<String> majorCategories = new List<String>(); // 大項目を格納するリスト
        // Product__cオブジェクトのCategory__c項目から重複しない値を取得
        for (AggregateResult ar : [SELECT Category__c FROM Product__c WHERE Category__c != NULL GROUP BY Category__c ORDER BY Category__c]) {// クエリの結果をループ
            majorCategories.add((String)ar.get('Category__c'));// 各大項目をリストに追加
        }
        return majorCategories;// 取得した大項目のリストを返す
    }

    // 選択された大項目に基づいて小項目を取得するメソッド
    @AuraEnabled(cacheable=true)// 小項目を取得するメソッド
    public static List<String> getMinorCategories(String selectedMajorCategory) {
        List<String> minorCategories = new List<String>(); // 小項目を格納するリスト
        if (String.isNotBlank(selectedMajorCategory)) {
            // Product__cオブジェクトのSubCategory__c項目から、指定された大項目に紐づく重複しない値を取得
            for (AggregateResult ar : [SELECT SubCategory__c FROM Product__c WHERE Category__c = :selectedMajorCategory AND SubCategory__c != NULL GROUP BY SubCategory__c ORDER BY SubCategory__c]) {
                minorCategories.add((String)ar.get('SubCategory__c')); // 各小項目をリストに追加
            }
        }
        return minorCategories; // 取得した小項目のリストを返す
    }

    // 選択された大項目と小項目に基づいて商品を絞り込むメソッド
    @AuraEnabled(cacheable=true)
    public static List<Product__c> getFilteredProducts(String majorCategory, String minorCategory) {
        String query = 'SELECT Id, Name, Category__c, SubCategory__c, DefaultUnitPrice__c, DefaultCostPrice__c FROM Product__c';// 商品を取得するクエリの初期部分
        List<String> conditions = new List<String>(); // 条件を格納するリスト

        // 大項目と小項目の条件を追加
        if (String.isNotBlank(majorCategory)) {
            conditions.add('Category__c = \'' + String.escapeSingleQuotes(majorCategory) + '\''); // 大項目の条件を追加
        }
        if (String.isNotBlank(minorCategory)) {// 小項目の条件を追加
            conditions.add('SubCategory__c = \'' + String.escapeSingleQuotes(minorCategory) + '\'');// 小項目の条件を追加
        }

        // 条件がある場合はWHERE句を追加
        if (!conditions.isEmpty()) {
            query += ' WHERE ' + String.join(conditions, ' AND ');// 条件をクエリに追加
        }
        query += ' ORDER BY Name LIMIT 100'; // 取得件数を制限

        // クエリを実行して商品を取得
        // Database.queryを使用して動的にクエリを実行
        return Database.query(query);
    }
}