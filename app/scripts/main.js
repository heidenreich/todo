console.log('Here goes nothing....');







var todoList = [
	{
   	description: 'Need bread',
   	done: false,
   	id: _.uniqueId()
  	},
  	{
   	description: 'kill bill',
   	done: true,
   	id: _.uniqueId()
  },
  {
   	description: 'fly a kite',
   	done: false,
   	id: _.uniqueId()
  	}
]


// Remember the list between visits
var STORAGE_KEY = 'todo-list';

function saveTodos() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(todoList));
    } catch (e) {} // private browsing or storage full, carry on without saving
}

function loadTodos() {
    try {
        var saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
        if (_.isArray(saved)) {
            // fresh ids, so they can't clash with ones handed out later
            todoList = _.map(saved, function(item){
                return { description: item.description, done: item.done, id: _.uniqueId() };
            });
        }
    } catch (e) {} // nothing usable saved, keep the preloaded data
}

$(document).ready(function(){

  	var todoTemplate = _.template($('.todo-template').text())

    function findTodo(element) {
        var id = $(element).closest('.todo-item').attr('id').split('-')[1];
        return _.findWhere(todoList, { id: id });
    }

    loadTodos();

  // render preloaded data
  	_.each(todoList, function(item){
  		$('.todo-items').prepend( todoTemplate(item) )
  	})

  	$('.todo-items').on('click', '.js-remove-todo', function(){
    	var parentId = $(this).parent().attr('id').split('-')[1];

    	todoList = _.reject(todoList, function(item){ 
      return item.id == parentId;
   	})

    	$(this).parent().remove();
    	saveTodos();

  	})

  // Setup Add Button click event
    function addTodo() {
        var input = $('.js-new-todo-input');
        var description = $.trim(input.val());

        if (!description) { return; }

        var todo = {
            description: description,
            done: false,
            id: _.uniqueId()
        };

        todoList.push(todo);
        $('.todo-items').prepend(todoTemplate(todo));
        input.val('');
        saveTodos();
    }

    $('.js-add-todo').click(addTodo);

    $('.js-new-todo-input').keydown(function(e){
        if (e.which === 13) { addTodo(); }
    });

    $('.todo-items').on('click', '.js-complete-todo', function(){
        var todo = findTodo(this);
        todo.done = !todo.done;
        $(this).siblings('.description').toggleClass('completed', todo.done);
        saveTodos();
    });

  // The pencil: swap the text for an input. Enter, blur or the pencil saves, Escape cancels
    $('.todo-items').on('click', '.js-edit-todo', function(){
        var item = $(this).closest('.todo-item');

        var open = item.find('.js-edit-todo-input');

        if (open.length) { return finishEditing(open, true); }

        var input = $('<input type="text" class="form-control js-edit-todo-input edit-todo-input">');
        input.val(findTodo(this).description);
        item.find('.text').hide().after(input);
        input.focus().select();
    });

    // keep focus in the input, so a second click on the pencil saves instead of reopening
    $('.todo-items').on('mousedown', '.js-edit-todo', function(e){
        e.preventDefault();
    });

    $('.todo-items').on('keydown', '.js-edit-todo-input', function(e){
        if (e.which === 13) { finishEditing($(this), true); }
        if (e.which === 27) { finishEditing($(this), false); }
    });

    $('.todo-items').on('blur', '.js-edit-todo-input', function(){
        finishEditing($(this), true);
    });

    function finishEditing(input, save) {
        // removing a focused input blurs it, so unhook it first or we'd land here twice
        input.removeClass('js-edit-todo-input');

        var item = input.closest('.todo-item');
        var todo = findTodo(input);
        var description = $.trim(input.val());

        if (save && description) {
            todo.description = description;
            saveTodos();
        }

        input.remove();
        item.find('.text').text(todo.description).show();
    }

});
