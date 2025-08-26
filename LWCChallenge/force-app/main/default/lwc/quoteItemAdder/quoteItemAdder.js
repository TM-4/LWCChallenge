import { LightningElement, api, track, wire } from 'lwc';
import { createRecord } from 'lightning/uiRecordApi';
import { ShowToastEvent } from 'lightning/platformShowToastEvent';
import { RefreshEvent } from 'lightning/refresh';
import { CloseActionScreenEvent } from 'lightning/actions';

// 商品フィルタリングのためのApexメソッドをインポート
import getMajorCategories from '@salesforce/apex/ProductFilterController.getMajorCategories';
import getMinorCategories from '@salesforce/apex/ProductFilterController.getMinorCategories';
import getFilteredProducts from '@salesforce/apex/ProductFilterController.getFilteredProducts';

// スキーマのインポート
import QUOTE_LINE_ITEM_OBJECT from '@salesforce/schema/EstimateLineItem__c';// 見積明細オブジェクト
import NAME_FIELD from '@salesforce/schema/EstimateLineItem__c.Name';// 見積明細名フィールド
import PRODUCT_FIELD from '@salesforce/schema/EstimateLineItem__c.Product__c';// 商品フィールド
import QUANTITY_FIELD from '@salesforce/schema/EstimateLineItem__c.Quantity__c'; // 数量フィールド
import UNIT_PRICE_FIELD from '@salesforce/schema/EstimateLineItem__c.UnitPrice__c'; // 単価フィールド
import COST_FIELD from '@salesforce/schema/EstimateLineItem__c.CostPrice__c'; // 原価フィールド
import SUBTOTAL_FIELD from '@salesforce/schema/EstimateLineItem__c.Subtotal__c'; // 小計フィールド
import QUOTE_FIELD from '@salesforce/schema/EstimateLineItem__c.Estimate__c'; // 見積フィールド

// 列の定義
const COLUMNS = [
    { label: '商品名', fieldName: 'Name' }, // 商品名フィールド
    { label: '商品コード', fieldName: 'ProductCode', type: 'text', cellAttributes: { alignment: 'left' } }, // 商品コードフィールド
    { label: '大項目', fieldName: 'MajorCategory__c', type: 'text', cellAttributes: { alignment: 'left' } }, // 大項目フィールド
    { label: '小項目', fieldName: 'MinorCategory__c', type: 'text', cellAttributes: { alignment: 'left' } }, // 小項目フィールド
    { label: '販売価格', fieldName: 'DefaultUnitPrice__c', type: 'currency', cellAttributes: { alignment: 'left' } },// 販売価格フィールド
    { label: '原価', fieldName: 'DefaultCostPrice__c', type: 'currency', cellAttributes: { alignment: 'left' } },// 原価フィールド
];

export default class QuoteItemAdder extends LightningElement {
    @api recordId; // 親コンポーネントから渡されるレコードID
    columns = COLUMNS; // データテーブルの列定義

    // フォームフィールドのバインディング
    @track lineItemName; // 見積明細名
    @track selectedProductId; // 選択された商品ID
    @track quantity = 1; // 初期数量は1
    @track unitPrice; // 単価
    @track costPrice; // 原価
    @track subtotal; // 小計

    // カテゴリの選択
    @track selectedCategory = ''; // 選択された大項目
    @track selectedSubCategory = ''; // 選択された小項目
    @track categoryOptions = []; // 大項目の選択肢
    @track subCategoryOptions = []; // 小項目の選択肢

    // 商品リスト
    @track products = []; // 商品リスト
    @track isLoading = false; // ローディング状態

    // 親コンポーネントからのレコードIDを受け取る
    @wire(getMajorCategories)// 大項目の取得
    wiredMajorCategories({ error, data }) {
        if (data) {
            this.categoryOptions = data.map(category => ({ label: category, value: category })); // 大項目の選択肢を設定
        } else if (error) {
            this.showToast('Error', 'カテゴリの読み込み中にエラーが発生しました。', 'error');// エラーメッセージを表示
        }
    }

    // キャンセルボタンの処理
    handleCancel() {
        this.dispatchEvent(new CloseActionScreenEvent());// クローズアクションをトリガー
    }

    // フォームをリセットするメソッド
    resetForm() {
        this.lineItemName = ''; // 見積明細名をリセット
        this.selectedProductId = null; // 選択された商品IDをリセット
        this.quantity = 1; // 数量をリセット
        this.unitPrice = null; // 単価をリセット
        this.costPrice = null; // 原価をリセット
        this.subtotal = null; // 小計をリセット
        this.selectedCategory = ''; // 選択された大項目をリセット
        this.selectedSubCategory = ''; // 選択された小項目をリセット
        this.subCategoryOptions = []; // 小項目の選択肢をリセット
        this.products = []; // 商品リストをリセット
    }

    // フォームフィールドの変更を処理
    handleFieldChange(event) { // フォームフィールドの変更を処理
        const field = event.target.dataset.field; // データ属性からフィールド名を取得
        this[field] = event.target.value; // フィールドの値を更新
        if (field === 'quantity' || field === 'unitPrice') { // 数量または単価が変更された場合、小計を再計算
            this.calculateSubtotal(); // 小計を再計算
        }
    }

    // 大項目の変更を処理
    handleCategoryChange(event) { // 大項目の変更を処理
        this.selectedCategory = event.detail.value; // 選択された大項目を更新
        this.selectedSubCategory = '';  // 小項目をリセット
        this.subCategoryOptions = []; // 小項目の選択肢をリセット
        this.products = []; // 商品リストをリセット

        if (this.selectedCategory) { // 大項目が選択された場合
            getMinorCategories({ selectedMajorCategory: this.selectedCategory }) // 小項目を取得
                .then(result => {
                    this.subCategoryOptions = result.map(subCategory => ({ label: subCategory, value: subCategory })); // 小項目の選択肢を設定
                    // 小項目が選択されていない場合、商品を再取得
                    if (result.length === 0) {
                        this.fetchProducts();
                    }
                })
                .catch(error => {
                    this.showToast('Error', '小カテゴリの読み込み中にエラーが発生しました。', 'error');// エラーメッセージを表示
                });
        }
    }

    // 小項目の変更を処理
    handleSubCategoryChange(event) {
        this.selectedSubCategory = event.detail.value; // 選択された小項目を更新
        this.fetchProducts();// 小項目が選択された場合、商品を再取得
    }

    // 商品を取得するメソッド
    fetchProducts() {
        this.isLoading = true; // ローディング状態を開始
        getFilteredProducts({
            majorCategory: this.selectedCategory, // 選択された大項目
            minorCategory: this.selectedSubCategory // 選択された小項目
        })
        .then(result => {
            this.products = result; // 商品リストを更新
        })
        .catch(error => {
            this.showToast('Error', '商品の検索中にエラーが発生しました。', 'error'); // エラーメッセージを表示
            this.products = []; // 商品リストを空にする
        })
        .finally(() => {
            this.isLoading = false; // ローディング状態を終了
        });
    }

    // 商品の選択を処理
    handleRowSelection(event) {
        const selectedRows = event.detail.selectedRows; // 選択された行を取得
        if (selectedRows.length > 0) { // 選択された行がある場合
            const selectedProduct = selectedRows[0]; // 最初の選択された行を取得
            this.selectedProductId = selectedProduct.Id; // 選択された商品のIDを設定
            this.lineItemName = selectedProduct.Name; // 見積明細名を設定
            this.unitPrice = selectedProduct.DefaultUnitPrice__c; // 単価を設定
            this.costPrice = selectedProduct.DefaultCostPrice__c; // 原価を設定
            this.calculateSubtotal(); // 小計を再計算
        }
    }

    // 小計を計算するメソッド
    calculateSubtotal() {
        const qty = parseFloat(this.quantity); // 数量を数値に変換
        const price = parseFloat(this.unitPrice); // 単価を数値に変換
        if (!isNaN(qty) && !isNaN(price)) { // 数量と単価が有効な数値の場合
            this.subtotal = qty * price; // 小計を計算
        } else {
            this.subtotal = null; // 数量または単価が無効な場合、小計をnullに設定
        }
    }

    // 保存ボタンの処理
    handleSave() {
        if (!this.selectedProductId) { // 商品が選択されていない場合
            this.showToast('Error', 'テーブルから商品を選択してください。', 'error'); // エラーメッセージを表示
            return;// 商品が選択されていない場合、エラーメッセージを表示
        }
        if (!this.lineItemName) { // 見積明細名が入力されていない場合
            this.showToast('Error', '見積明細名を入力してください。', 'error'); // エラーメッセージを表示
            return;// 見積明細名が入力されていない場合、エラーメッセージを表示
        }

        const fields = {}; // レコードのフィールドを格納するオブジェクト
        fields[QUOTE_FIELD.fieldApiName] = this.recordId; // 親レコードのIDを設定
        fields[NAME_FIELD.fieldApiName] = this.lineItemName; // 見積明細名を設定
        fields[PRODUCT_FIELD.fieldApiName] = this.selectedProductId; // 選択された商品のIDを設定
        fields[QUANTITY_FIELD.fieldApiName] = this.quantity; // 数量を設定
        fields[UNIT_PRICE_FIELD.fieldApiName] = this.unitPrice; // 単価を設定
        fields[COST_FIELD.fieldApiName] = this.costPrice; // 原価を設定
        fields[SUBTOTAL_FIELD.fieldApiName] = this.subtotal; // 小計を設定

        const recordInput = { apiName: QUOTE_LINE_ITEM_OBJECT.objectApiName, fields }; // レコードの入力オブジェクトを作成

        createRecord(recordInput) // レコードを作成
            .then(record => { // レコードの作成が成功した場合
                this.showToast('Success', `見積明細が作成されました (ID: ${record.id})`, 'success'); // 成功メッセージを表示
                this.dispatchEvent(new CloseActionScreenEvent()); // クローズアクションをトリガー
                this.dispatchEvent(new RefreshEvent()); // 親コンポーネントをリフレッシュ
            })
            .catch(error => { // レコードの作成が失敗した場合
                const errorMessage = error.body?.message || 'An unknown error occurred.'; // エラーメッセージを取得
                this.showToast('Error', errorMessage, 'error'); // エラーメッセージを表示
            });
    }

    showToast(title, message, variant) { // トーストメッセージを表示するヘルパーメソッド
        this.dispatchEvent(new ShowToastEvent({ title, message, variant })); // トーストイベントをディスパッチ
    }
}